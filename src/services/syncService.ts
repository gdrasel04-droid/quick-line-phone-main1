import {
  collection,
  doc,
  DocumentSnapshot,
  getDoc,
  getDocFromServer,
  getDocs,
  limit,
  query,
  setDoc,
  startAfter,
  deleteDoc,
  where,
  onSnapshot,
  Unsubscribe,
} from 'firebase/firestore';
import {
  db,
  auth,
  handleFirestoreError,
  OperationType,
  markFirestoreCacheForRecovery,
  isQuotaExceededError,
  pauseFirestoreNetworkForQuota,
  resumeFirestoreNetwork,
  wasQuotaErrorObservedRecently,
  getLastQuotaObservedMessage,
  onQuotaErrorObserved,
} from '../firebase';
import { storage } from './storage';
import { idbStorage, ShopSyncWatermark } from './idbStorage';
import { sanitizeForFirestore } from '../utils/firestoreSanitizer';
import {
  cleanupOrphanedPublicInvoicesInCloud,
  cleanupPublicInvoicesInCloudByDateRange,
  deletePublicInvoicesFromCloud,
  flushPendingPublicInvoices,
  getPendingPublicInvoiceCountSync,
} from './publicInvoiceService';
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

export type SyncCircuitBreakerReason =
  | 'quota_exceeded'
  | 'permission_denied'
  | 'unauthenticated'
  | 'timeout'
  | 'repeated_failures'
  | 'manual_pause';

export interface SyncCircuitBreakerState {
  open: boolean;
  reason: SyncCircuitBreakerReason;
  errorCode?: string | null;
  errorMessage: string;
  openedAtMs: number;
  cooldownUntilMs: number;
  failureCount: number;
  requiresManualReset: boolean;
}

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
  circuitBreakerOpen: boolean;
  circuitBreakerReason: SyncCircuitBreakerReason | null;
  circuitBreakerMessage: string | null;
  circuitBreakerOpenedAt: string | null;
  circuitBreakerCooldownUntil: string | null;
  isLeaderTab: boolean;
  isSleeping: boolean;
  error: string | null;
}

export const SYNC_CIRCUIT_BREAKER_KEY = 'quickline_sync_circuit_breaker_v1';
export const SYNC_LEADER_LEASE_KEY = 'quickline_sync_leader_lease_v1';
export const SYNC_COORDINATION_CHANNEL = 'quickline_sync_coordination_v1';
export const SYNCED_SHARD_IDS_KEY = 'quickline_synced_shard_ids_v2';
const PLANS_LAST_FETCH_KEY = 'quickline_plans_last_fetch_ms_v1';

type SyncListener = (state: SyncStatusState) => void;

const RETRY_BACKOFF_MS = [15000, 45000, 90000];
const MAX_TRANSIENT_AUTO_RETRIES = 3;
const TRANSIENT_BREAKER_COOLDOWN_MS = 120_000; // 2 minutes auto-cooldown (never locks permanently)
const TRANSIENT_BREAKER_MAX_AGE_MS = 3 * 60 * 1000;
const LEADER_LEASE_TTL_MS = 18000;
const LEADER_HEARTBEAT_INTERVAL_MS = 8000;
const FIRESTORE_OP_TIMEOUT_MS = 15000;
const MAX_SAFE_FIRESTORE_DOC_BYTES = FIRESTORE_HARD_DOC_LIMIT_BYTES - 120_000; // ~928 KB hard client guard
const SHARD_WRITE_CONCURRENCY = 4;
const SHARD_READ_CONCURRENCY = 4;
const AUTO_SYNC_RATE_WINDOW_MS = 5 * 60 * 1000;
const MAX_AUTO_SYNCS_PER_WINDOW = 20;
const MAX_AUTO_WRITE_KIB_PER_WINDOW = 4096;
const AUTO_UNCHANGED_REV_COOLDOWN_MS = 180_000;
const MIN_AUTO_PUSH_GAP_MS = 60_000; // Minimum 60s gap so rapid consecutive POS sales batch into 1 shard push
const AUTO_BATCH_DEBOUNCE_MS = 120_000; // 2m coalesced batch window (all sales read/write locally in IndexedDB immediately)
const TAB_SLEEP_IDLE_MS = 600_000; // 10 minutes visible inactivity before detaching real-time listeners
const TAB_HIDDEN_SLEEP_MS = 180_000; // 3 minutes background/hidden tab inactivity sleep to save cloud reads
const PLANS_CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days cache for subscription plans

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
  private leaderHeartbeatTimer: any = null;
  private breakerRecoveryTimer: any = null;
  private leaderPingTimer: any = null;
  private sawRemoteLeaderPong: boolean = false;
  private consecutiveTimeoutCount: number = 0;
  private retryAttemptCount: number = 0;
  private consecutiveFailureCount: number = 0;
  private isMergingFromCloud: boolean = false;
  private clientId: string = `client_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
  private unsubscribeSnapshot: Unsubscribe | null = null;
  private unsubscribeGlobalSnapshot: Unsubscribe | null = null;
  private unsubscribeShopDoc: Unsubscribe | null = null;
  private currentListenedShopId: string | null = null;
  private currentListenedShopDocId: string | null = null;
  private primedManifestScopes: Set<string> = new Set();
  private cachedOwnerIdByDoc: Map<string, string> = new Map();
  private remoteManifestShardIdsByScope: Map<string, Set<string>> = new Map();
  private remoteManifestShardChecksumsByScope: Map<string, Map<string, string>> = new Map();
  private manifestExistsByScope: Map<string, boolean> = new Map();
  private lastSyncedRevisionByScope: Map<string, number> = new Map();
  private lastPulledManifestSigByScope: Map<string, string> = new Map();
  private lastHandledStorageRevision: number = 0;
  private inMemoryShardCache: Map<string, { checksum?: string; collections: Record<string, any> }> = new Map();
  private lastBootUid: string | null = null;
  private syncCoordChannel: BroadcastChannel | null = null;
  private circuitBreakerState: SyncCircuitBreakerState | null = null;
  private isLeaderTab: boolean = false;
  private isSleeping: boolean = false;
  private lastUserActivityAtMs: number = Date.now();
  private lastAutoPushCompletedAtMs: number = 0;
  private sleepWatchTimer: any = null;
  private shopFetchInFlight: Map<string, Promise<ShopBranch | null>> = new Map();
  private lastShopFetchAtMs: Map<string, number> = new Map();
  private autoSyncRunTimestamps: number[] = [];
  private autoSyncWriteKibLog: Array<{ ts: number; kib: number }> = [];
  private lastAutoAttemptRev: number | null = null;
  private lastAutoAttemptAtMs: number = 0;
  private currentSyncIsManual: boolean = false;

  constructor() {
    this.init();
  }

  private recordAutoSyncWriteBytes(bytes: number) {
    if (this.currentSyncIsManual) return;
    const now = Date.now();
    const kib = Math.max(1, Math.ceil((bytes || 1024) / 1024));
    this.autoSyncWriteKibLog.push({ ts: now, kib });
    const cutoff = now - AUTO_SYNC_RATE_WINDOW_MS;
    this.autoSyncWriteKibLog = this.autoSyncWriteKibLog.filter((entry) => entry.ts >= cutoff);
  }

  private enforceAutoSyncRateGuard(): boolean {
    const now = Date.now();
    const cutoff = now - AUTO_SYNC_RATE_WINDOW_MS;
    this.autoSyncRunTimestamps = this.autoSyncRunTimestamps.filter((ts) => ts >= cutoff);
    this.autoSyncWriteKibLog = this.autoSyncWriteKibLog.filter((entry) => entry.ts >= cutoff);
    const totalWriteKib = this.autoSyncWriteKibLog.reduce((sum, entry) => sum + entry.kib, 0);

    if (
      this.autoSyncRunTimestamps.length >= MAX_AUTO_SYNCS_PER_WINDOW ||
      totalWriteKib >= MAX_AUTO_WRITE_KIB_PER_WINDOW
    ) {
      this.tripCircuitBreaker({
        reason: 'repeated_failures',
        errorCode: 'auto_sync_rate_guard',
        errorMessage: `Auto-sync paused briefly (${this.autoSyncRunTimestamps.length} syncs, ~${totalWriteKib} KB writes in 5 min) to protect Firestore daily quota.`,
        cooldownMs: 5 * 60 * 1000,
        requiresManualReset: false,
      });
      return false;
    }

    this.autoSyncRunTimestamps.push(now);
    return true;
  }

  private withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
    if (wasQuotaErrorObservedRecently(120_000)) {
      const err: any = new Error(
        getLastQuotaObservedMessage() || `${label} aborted: Firestore daily quota exceeded.`
      );
      err.code = 'resource-exhausted';
      return Promise.reject(err);
    }
    return new Promise<T>((resolve, reject) => {
      let settled = false;
      let unsubQuota: (() => void) | null = null;
      const cleanup = () => {
        clearTimeout(timer);
        if (unsubQuota) {
          try {
            unsubQuota();
          } catch {}
          unsubQuota = null;
        }
      };
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        cleanup();
        const err: any = new Error(`${label} timed out (>${ms}ms).`);
        err.code = wasQuotaErrorObservedRecently(120_000) ? 'resource-exhausted' : 'timeout';
        reject(err);
      }, ms);
      unsubQuota = onQuotaErrorObserved(() => {
        if (settled) return;
        settled = true;
        cleanup();
        const err: any = new Error(
          getLastQuotaObservedMessage() || `${label} aborted: Firestore daily quota exceeded.`
        );
        err.code = 'resource-exhausted';
        reject(err);
      });
      promise.then(
        (value) => {
          if (settled) return;
          settled = true;
          cleanup();
          resolve(value);
        },
        (err) => {
          if (settled) return;
          settled = true;
          cleanup();
          reject(err);
        }
      );
    });
  }

  private isTransientBreakerReason(reason?: SyncCircuitBreakerReason | null): boolean {
    return reason === 'timeout' || reason === 'repeated_failures';
  }

  private loadCircuitBreakerFromStorage(): SyncCircuitBreakerState | null {
    try {
      if (typeof localStorage === 'undefined') return null;
      const raw = localStorage.getItem(SYNC_CIRCUIT_BREAKER_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as SyncCircuitBreakerState;
      if (!parsed || typeof parsed !== 'object' || !parsed.open) {
        localStorage.removeItem(SYNC_CIRCUIT_BREAKER_KEY);
        return null;
      }
      const now = Date.now();
      const openedAt = Number(parsed.openedAtMs || 0);
      const cooldownUntil = Number(parsed.cooldownUntilMs || 0);

      // Auto-heal transient timeout / repeated_failures pauses (including legacy stuck entries)
      if (this.isTransientBreakerReason(parsed.reason)) {
        if (
          parsed.requiresManualReset ||
          cooldownUntil <= now ||
          (openedAt > 0 && now - openedAt > TRANSIENT_BREAKER_MAX_AGE_MS)
        ) {
          localStorage.removeItem(SYNC_CIRCUIT_BREAKER_KEY);
          return null;
        }
        return parsed;
      }

      // If auth was restored, auto-clear 'unauthenticated' breaker
      if (parsed.reason === 'unauthenticated' && auth.currentUser) {
        localStorage.removeItem(SYNC_CIRCUIT_BREAKER_KEY);
        return null;
      }

      if (!parsed.requiresManualReset && cooldownUntil <= now) {
        localStorage.removeItem(SYNC_CIRCUIT_BREAKER_KEY);
        return null;
      }
      return parsed;
    } catch {
      return null;
    }
  }

  public getCircuitBreakerState(): SyncCircuitBreakerState | null {
    const stored = this.loadCircuitBreakerFromStorage();
    this.circuitBreakerState = stored;
    return stored ? { ...stored } : null;
  }

  public isCircuitBreakerOpen(): boolean {
    const st = this.getCircuitBreakerState();
    if (!st || !st.open) return false;
    if (this.isTransientBreakerReason(st.reason)) {
      return Number(st.cooldownUntilMs || 0) > Date.now();
    }
    if (st.requiresManualReset) return true;
    return Number(st.cooldownUntilMs || 0) > Date.now();
  }

  private scheduleBreakerAutoRecovery(delayMs: number) {
    if (this.breakerRecoveryTimer) {
      clearTimeout(this.breakerRecoveryTimer);
      this.breakerRecoveryTimer = null;
    }
    const safeDelay = Math.max(2000, Math.min(delayMs + 500, 10 * 60 * 1000));
    this.breakerRecoveryTimer = setTimeout(() => {
      this.breakerRecoveryTimer = null;
      const st = this.getCircuitBreakerState();
      if (!st || !st.open) {
        this.consecutiveFailureCount = 0;
        this.retryAttemptCount = 0;
        this.error = null;
        this.setupRealtimeListeners();
        this.notify();
        if (
          this.isOnline &&
          auth.currentUser &&
          !this.isSyncing &&
          this.hasMeaningfulUnsyncedChanges() &&
          this.tryAcquireLeaderLease()
        ) {
          void this.syncWithFirebase();
        }
      }
    }, safeDelay);
  }

  private broadcastCoordSignal(msg: { type: string; tabId?: string; reason?: string }) {
    try {
      this.syncCoordChannel?.postMessage({ ...msg, tabId: msg.tabId || this.clientId });
    } catch {}
  }

  public tripCircuitBreaker(params: {
    reason: SyncCircuitBreakerReason;
    errorCode?: string | null;
    errorMessage: string;
    cooldownMs?: number;
    requiresManualReset?: boolean;
  }): SyncCircuitBreakerState {
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }
    this.clearRetryTimer();
    this.hasPendingSyncRequest = false;
    this.pendingForcePull = false;
    this.cleanupRealtimeListeners();

    const isTransient = this.isTransientBreakerReason(params.reason);
    const now = Date.now();
    const defaultCooldown =
      params.reason === 'quota_exceeded'
        ? 86_400_000
        : params.reason === 'permission_denied'
        ? 21_600_000
        : params.reason === 'unauthenticated'
        ? 3_600_000
        : TRANSIENT_BREAKER_COOLDOWN_MS;

    const cooldownMs = params.cooldownMs ?? defaultCooldown;
    const requiresManualReset = isTransient ? false : params.requiresManualReset !== false;

    const prevCount = this.circuitBreakerState?.failureCount || 0;
    const nextState: SyncCircuitBreakerState = {
      open: true,
      reason: params.reason,
      errorCode: params.errorCode || null,
      errorMessage: String(params.errorMessage || 'Sync paused by circuit breaker.').slice(0, 400),
      openedAtMs: now,
      cooldownUntilMs: now + cooldownMs,
      failureCount: prevCount + 1,
      requiresManualReset,
    };

    this.circuitBreakerState = nextState;
    this.error = `Sync paused (${nextState.reason}): ${nextState.errorMessage}`;
    if (nextState.reason === 'quota_exceeded') {
      pauseFirestoreNetworkForQuota();
    }
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(SYNC_CIRCUIT_BREAKER_KEY, JSON.stringify(nextState));
      }
    } catch {}
    if (!requiresManualReset) {
      this.scheduleBreakerAutoRecovery(cooldownMs);
    }
    this.broadcastCoordSignal({ type: 'CIRCUIT_BREAKER_OPENED', reason: nextState.reason });
    this.notify();
    return { ...nextState };
  }

  public resetCircuitBreaker(options?: { triggerSync?: boolean }): { success: boolean; error?: string } {
    if (this.breakerRecoveryTimer) {
      clearTimeout(this.breakerRecoveryTimer);
      this.breakerRecoveryTimer = null;
    }
    this.circuitBreakerState = null;
    this.consecutiveFailureCount = 0;
    this.consecutiveTimeoutCount = 0;
    this.retryAttemptCount = 0;
    this.error = null;
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem(SYNC_CIRCUIT_BREAKER_KEY);
      }
    } catch {}
    void resumeFirestoreNetwork().then(() => {
      if (this.isCircuitBreakerOpen()) return;
      this.setupRealtimeListeners();
      if (options?.triggerSync) {
        void this.syncWithFirebase({ forcePull: true, manualUserTrigger: true });
      }
    });
    this.broadcastCoordSignal({ type: 'CIRCUIT_BREAKER_RESET' });
    this.notify();
    return { success: true };
  }

  private classifySyncFailure(err: any): {
    immediateTrip: boolean;
    reason: SyncCircuitBreakerReason;
    code: string;
    message: string;
  } {
    const code = String(err?.code || '').trim().toLowerCase();
    const message = String(err?.message || err || 'Unknown sync failure');
    const lower = `${code} ${message}`.toLowerCase();

    const isTimedOut =
      lower.includes('timed out') || code === 'timeout' || code === 'deadline-exceeded';
    const sawQuotaConsoleErr = wasQuotaErrorObservedRecently(120_000);

    if (
      isQuotaExceededError(err) ||
      code.includes('resource-exhausted') ||
      lower.includes('resource-exhausted') ||
      lower.includes('quota') ||
      lower.includes('429') ||
      lower.includes('too many requests') ||
      (isTimedOut && sawQuotaConsoleErr)
    ) {
      return {
        immediateTrip: true,
        reason: 'quota_exceeded',
        code: 'resource-exhausted',
        message: getLastQuotaObservedMessage() || message,
      };
    }
    if (
      code.includes('permission-denied') ||
      lower.includes('permission-denied') ||
      lower.includes('missing or insufficient permissions')
    ) {
      return {
        immediateTrip: true,
        reason: 'permission_denied',
        code: code || 'permission-denied',
        message,
      };
    }
    if (
      code.includes('unauthenticated') ||
      lower.includes('unauthenticated') ||
      lower.includes('sign in required') ||
      !auth.currentUser
    ) {
      return {
        immediateTrip: true,
        reason: 'unauthenticated',
        code: code || 'unauthenticated',
        message,
      };
    }
    if (lower.includes('timed out') || code === 'timeout' || code === 'deadline-exceeded') {
      return {
        immediateTrip: false,
        reason: 'timeout',
        code: code || 'timeout',
        message,
      };
    }
    return {
      immediateTrip: false,
      reason: 'repeated_failures',
      code: code || 'sync_error',
      message,
    };
  }

  private forceClaimLeaderLease(): boolean {
    try {
      if (typeof localStorage === 'undefined') {
        this.isLeaderTab = true;
        return true;
      }
      const now = Date.now();
      localStorage.setItem(
        SYNC_LEADER_LEASE_KEY,
        JSON.stringify({
          tabId: this.clientId,
          acquiredAtMs: now,
          expiresAtMs: now + LEADER_LEASE_TTL_MS,
        })
      );
      this.isLeaderTab = true;
      return true;
    } catch {
      this.isLeaderTab = true;
      return true;
    }
  }

  private tryAcquireLeaderLease(): boolean {
    const prevLeader = this.isLeaderTab;
    try {
      if (typeof localStorage === 'undefined') {
        this.isLeaderTab = true;
        return true;
      }
      const now = Date.now();
      const raw = localStorage.getItem(SYNC_LEADER_LEASE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (
          parsed &&
          parsed.tabId &&
          parsed.tabId !== this.clientId &&
          Number(parsed.expiresAtMs || 0) > now
        ) {
          this.isLeaderTab = false;
          if (prevLeader !== this.isLeaderTab) {
            this.notify();
          }
          return false;
        }
      }
      this.forceClaimLeaderLease();
      if (prevLeader !== this.isLeaderTab) {
        this.notify();
      }
      return true;
    } catch {
      this.isLeaderTab = true;
      return true;
    }
  }

  private verifyOrReclaimLeaderLease(): void {
    if (this.tryAcquireLeaderLease()) {
      return;
    }
    if (!this.syncCoordChannel) {
      return;
    }
    this.sawRemoteLeaderPong = false;
    this.broadcastCoordSignal({ type: 'PING_LEADER' });
    if (this.leaderPingTimer) {
      clearTimeout(this.leaderPingTimer);
    }
    // If no active browser tab / window responds within 600ms, previous holder exited/reloaded
    this.leaderPingTimer = setTimeout(() => {
      this.leaderPingTimer = null;
      if (!this.sawRemoteLeaderPong && !this.isLeaderTab) {
        this.forceClaimLeaderLease();
        this.notify();
        if (
          !this.isCircuitBreakerOpen() &&
          this.isOnline &&
          auth.currentUser &&
          !this.isSyncing &&
          this.hasMeaningfulUnsyncedChanges()
        ) {
          this.triggerSync(250);
        }
      }
    }, 600);
  }

  private releaseLeaderLease(): void {
    this.isLeaderTab = false;
    try {
      if (typeof localStorage === 'undefined') return;
      const raw = localStorage.getItem(SYNC_LEADER_LEASE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed?.tabId === this.clientId) {
          localStorage.removeItem(SYNC_LEADER_LEASE_KEY);
        }
      }
    } catch {}
  }

  private persistSyncedShardIds(
    cleanScope: string,
    shardIds: Set<string>,
    manifestExists: boolean,
    revision?: number,
    pulledManifestSig?: string,
    shardChecksums?: Map<string, string>
  ) {
    try {
      if (typeof localStorage === 'undefined') return;
      const raw = localStorage.getItem(SYNCED_SHARD_IDS_KEY);
      const map = raw ? JSON.parse(raw) : {};
      const safeMap = map && typeof map === 'object' ? map : {};
      const prevEntry = safeMap[cleanScope] && typeof safeMap[cleanScope] === 'object' ? safeMap[cleanScope] : {};
      const resolvedChecksums =
        shardChecksums || this.remoteManifestShardChecksumsByScope.get(cleanScope);
      const checksumObj =
        resolvedChecksums && resolvedChecksums.size > 0
          ? Object.fromEntries(resolvedChecksums.entries())
          : prevEntry.shardChecksums && typeof prevEntry.shardChecksums === 'object'
          ? prevEntry.shardChecksums
          : {};
      safeMap[cleanScope] = {
        shardIds: Array.from(shardIds),
        shardChecksums: checksumObj,
        manifestExists,
        revision: Number(revision ?? this.lastSyncedRevisionByScope.get(cleanScope) ?? 0),
        pulledSig: pulledManifestSig ?? this.lastPulledManifestSigByScope.get(cleanScope) ?? prevEntry.pulledSig ?? '',
        updatedAt: new Date().toISOString(),
      };
      localStorage.setItem(SYNCED_SHARD_IDS_KEY, JSON.stringify(safeMap));
    } catch {}
  }

  private restorePersistedSyncedShardIds() {
    try {
      if (typeof localStorage === 'undefined') return;
      const raw = localStorage.getItem(SYNCED_SHARD_IDS_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return;
      for (const [scope, entry] of Object.entries<any>(parsed)) {
        if (entry && Array.isArray(entry.shardIds) && entry.shardIds.length > 0) {
          this.remoteManifestShardIdsByScope.set(scope, new Set(entry.shardIds.filter(Boolean)));
        }
        if (entry && entry.shardChecksums && typeof entry.shardChecksums === 'object') {
          const checksumMap = new Map<string, string>();
          for (const [docId, cs] of Object.entries<any>(entry.shardChecksums)) {
            if (docId && typeof cs === 'string' && cs) {
              checksumMap.set(docId, cs);
            }
          }
          if (checksumMap.size > 0) {
            this.remoteManifestShardChecksumsByScope.set(scope, checksumMap);
          }
        }
        if (entry && typeof entry.manifestExists === 'boolean') {
          this.manifestExistsByScope.set(scope, entry.manifestExists);
        }
        if (entry && typeof entry.revision === 'number' && entry.revision > 0) {
          this.lastSyncedRevisionByScope.set(scope, entry.revision);
        }
        if (entry && typeof entry.pulledSig === 'string' && entry.pulledSig) {
          this.lastPulledManifestSigByScope.set(scope, entry.pulledSig);
        }
      }
    } catch {}
  }

  private hasMeaningfulUnsyncedChanges(): boolean {
    if (this.pendingQueueCount > 0) {
      return true;
    }
    if (!this.hasPendingChanges) {
      return false;
    }
    const activeShopId = storage.getActiveShopId() || 'branch_1';
    const cleanScope = cleanSyncScopeId(activeShopId);
    const knownRev = this.lastSyncedRevisionByScope.get(cleanScope);
    const currentRev = storage.getLocalRevision();
    if (typeof knownRev === 'number' && knownRev === currentRev && this.pendingQueueCount === 0) {
      return false;
    }
    return true;
  }

  private init() {
    this.lastHandledStorageRevision = storage.getLocalRevision();
    this.circuitBreakerState = this.loadCircuitBreakerFromStorage();

    if (storage.didPerformFreshRebuildCutover()) {
      markFirestoreCacheForRecovery();
      this.hasPendingChanges = false;
      this.pendingQueueCount = 0;
      this.lastSyncTime = null;
      this.lastPullTime = null;
      this.lastManifestPublishedAt = null;
      this.activeShardsCount = 0;
      this.largestShardBytes = 0;
      this.migratedLegacySnapshot = false;
      this.remoteManifestShardIdsByScope.clear();
      this.remoteManifestShardChecksumsByScope.clear();
      this.manifestExistsByScope.clear();
      this.lastSyncedRevisionByScope.clear();
    } else {
      this.restorePersistedSyncedShardIds();
    }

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
      if (typeof BroadcastChannel !== 'undefined') {
        try {
          this.syncCoordChannel = new BroadcastChannel(SYNC_COORDINATION_CHANNEL);
          this.syncCoordChannel.onmessage = (ev) => {
            const msg = ev?.data;
            if (!msg || msg.tabId === this.clientId) return;
            if (msg.type === 'PING_LEADER') {
              if (this.isLeaderTab) {
                this.broadcastCoordSignal({ type: 'PONG_LEADER' });
              }
            } else if (msg.type === 'PONG_LEADER') {
              this.sawRemoteLeaderPong = true;
            } else if (msg.type === 'CIRCUIT_BREAKER_OPENED') {
              this.circuitBreakerState = this.loadCircuitBreakerFromStorage();
              if (msg.reason === 'quota_exceeded' || this.circuitBreakerState?.reason === 'quota_exceeded') {
                pauseFirestoreNetworkForQuota();
              }
              if (this.debounceTimer) {
                clearTimeout(this.debounceTimer);
                this.debounceTimer = null;
              }
              this.clearRetryTimer();
              this.cleanupRealtimeListeners();
              this.notify();
            } else if (msg.type === 'CIRCUIT_BREAKER_RESET') {
              this.circuitBreakerState = null;
              this.consecutiveFailureCount = 0;
              this.consecutiveTimeoutCount = 0;
              this.retryAttemptCount = 0;
              this.error = null;
              void resumeFirestoreNetwork().then(() => {
                if (!this.isCircuitBreakerOpen()) {
                  this.setupRealtimeListeners();
                }
              });
              this.notify();
            }
          };
        } catch {}
      }

      this.verifyOrReclaimLeaderLease();

      // Keep leader lease alive & detect crashed/closed sibling tabs immediately
      this.leaderHeartbeatTimer = setInterval(() => {
        this.verifyOrReclaimLeaderLease();
      }, LEADER_HEARTBEAT_INTERVAL_MS);

      window.addEventListener('beforeunload', () => this.releaseLeaderLease());
      window.addEventListener('pagehide', () => this.releaseLeaderLease());

      window.addEventListener('storage', (ev) => {
        if (ev.key === SYNC_CIRCUIT_BREAKER_KEY) {
          this.circuitBreakerState = this.loadCircuitBreakerFromStorage();
          if (this.circuitBreakerState?.open) {
            if (this.circuitBreakerState.reason === 'quota_exceeded') {
              pauseFirestoreNetworkForQuota();
            }
            if (this.debounceTimer) {
              clearTimeout(this.debounceTimer);
              this.debounceTimer = null;
            }
            this.clearRetryTimer();
            this.cleanupRealtimeListeners();
          }
          this.notify();
        } else if (ev.key === SYNC_LEADER_LEASE_KEY) {
          this.tryAcquireLeaderLease();
        }
      });

      const initialBreaker = this.getCircuitBreakerState();
      if (initialBreaker?.open) {
        if (this.debounceTimer) {
          clearTimeout(this.debounceTimer);
          this.debounceTimer = null;
        }
        this.clearRetryTimer();
        this.cleanupRealtimeListeners();
        if (!initialBreaker.requiresManualReset) {
          this.scheduleBreakerAutoRecovery(
            Math.max(1500, Number(initialBreaker.cooldownUntilMs || 0) - Date.now())
          );
        }
      }

      void this.hydrateQueueStateFromIdb();

      window.addEventListener('online', () => {
        this.isOnline = true;
        const cb = this.getCircuitBreakerState();
        if (cb?.open && this.isTransientBreakerReason(cb.reason)) {
          // Network just came back online — auto-clear transient timeout pause and sync queued items
          this.resetCircuitBreaker({ triggerSync: false });
        } else if (this.isCircuitBreakerOpen()) {
          this.notify();
          return;
        }
        this.error = null;
        this.retryAttemptCount = 0;
        this.consecutiveFailureCount = 0;
        this.clearRetryTimer();
        this.notify();
        this.setupRealtimeListeners();
        if (this.hasMeaningfulUnsyncedChanges() && this.tryAcquireLeaderLease()) {
          this.triggerSync(250);
          flushPendingPublicInvoices().catch(() => {});
        }
      });

      window.addEventListener('offline', () => {
        this.isOnline = false;
        this.notify();
      });

      const markUserActivity = () => {
        this.lastUserActivityAtMs = Date.now();
        if (this.isSleeping) {
          this.wakeFromSleepMode();
        }
      };

      for (const evt of ['pointerdown', 'keydown', 'touchstart', 'focus']) {
        window.addEventListener(evt, markUserActivity, { passive: true });
      }

      if (typeof document !== 'undefined') {
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'hidden') {
            if (
              !this.isCircuitBreakerOpen() &&
              typeof navigator !== 'undefined' &&
              navigator.onLine &&
              auth.currentUser &&
              this.hasMeaningfulUnsyncedChanges() &&
              !this.isSyncing &&
              (this.isLeaderTab || this.tryAcquireLeaderLease())
            ) {
              if (this.debounceTimer) {
                clearTimeout(this.debounceTimer);
                this.debounceTimer = null;
              }
              void this.syncWithFirebase();
            }
            return;
          }
          if (document.visibilityState === 'visible') {
            this.lastUserActivityAtMs = Date.now();
            if (navigator.onLine) {
              this.isOnline = true;
            }
            if (this.isSleeping) {
              this.wakeFromSleepMode();
            } else {
              this.verifyOrReclaimLeaderLease();
              if (
                !this.isCircuitBreakerOpen() &&
                navigator.onLine &&
                this.hasMeaningfulUnsyncedChanges() &&
                !this.isSyncing &&
                this.tryAcquireLeaderLease()
              ) {
                this.triggerSync(1500);
              }
            }
          }
        });
      }

      this.sleepWatchTimer = setInterval(() => {
        if (this.isSleeping || this.isSyncing || this.debounceTimer) return;
        const hiddenOrIdleMs = Date.now() - this.lastUserActivityAtMs;
        const isHidden = typeof document !== 'undefined' && document.visibilityState === 'hidden';
        if (hiddenOrIdleMs >= TAB_SLEEP_IDLE_MS || (isHidden && hiddenOrIdleMs >= TAB_HIDDEN_SLEEP_MS)) {
          this.enterSleepMode();
        }
      }, 15000);

      // Bounded background check: maintains leader role, auto-recovers expired transient breakers,
      // and flushes pending queue whenever online & idle (skips while sleeping).
      this.periodicTimer = setInterval(() => {
        if (this.isSleeping) return;
        this.verifyOrReclaimLeaderLease();
        const hadOpenFlag = Boolean(this.circuitBreakerState?.open);
        const stillOpen = this.isCircuitBreakerOpen();
        if (hadOpenFlag && !stillOpen) {
          this.consecutiveFailureCount = 0;
          this.retryAttemptCount = 0;
          this.error = null;
          this.setupRealtimeListeners();
          this.notify();
        }
        if (stillOpen || this.isSyncing || !this.isOnline) {
          return;
        }
        if (!this.isLeaderTab && !this.tryAcquireLeaderLease()) {
          return;
        }
        if (!this.hasMeaningfulUnsyncedChanges()) {
          if (this.hasPendingChanges && this.pendingQueueCount === 0) {
            this.hasPendingChanges = false;
            try {
              localStorage.removeItem('quickline_pending_sync_v1');
            } catch {}
            this.notify();
          }
          return;
        }
        const currentRev = storage.getLocalRevision();
        if (
          this.lastAutoAttemptRev === currentRev &&
          Date.now() - this.lastAutoAttemptAtMs < AUTO_UNCHANGED_REV_COOLDOWN_MS
        ) {
          return;
        }
        if (
          this.lastAutoPushCompletedAtMs > 0 &&
          Date.now() - this.lastAutoPushCompletedAtMs < MIN_AUTO_PUSH_GAP_MS
        ) {
          return;
        }
        if (!this.retryTimer) {
          void this.syncWithFirebase();
        }
      }, 60000);
    }

    onQuotaErrorObserved(() => {
      if (this.circuitBreakerState?.open && this.circuitBreakerState.reason === 'quota_exceeded') {
        this.cleanupRealtimeListeners();
        return;
      }
      this.tripCircuitBreaker({
        reason: 'quota_exceeded',
        errorCode: 'resource-exhausted',
        errorMessage:
          getLastQuotaObservedMessage() ||
          'Firestore daily free-tier quota exceeded. Cloud sync paused until quota resets (midnight Pacific Time).',
        requiresManualReset: true,
      });
    });

    // Listen to local storage modifications — ignore hydration, UI-only notify, and no-revision-change callbacks
    storage.subscribe(() => {
      if (
        this.isMergingFromCloud ||
        storage.isInternalHydrationActive() ||
        storage.shouldSuppressSyncEnqueue()
      ) {
        return;
      }
      const nextRev = storage.getLocalRevision();
      if (nextRev === this.lastHandledStorageRevision) {
        return;
      }
      this.lastHandledStorageRevision = nextRev;
      this.lastUserActivityAtMs = Date.now();
      if (this.isSleeping) {
        this.isSleeping = false;
      }

      const currentShop = storage.getActiveShopId() || 'branch_1';
      const clean = cleanSyncScopeId(currentShop);
      if (clean !== this.currentListenedShopId && !this.isCircuitBreakerOpen()) {
        this.setupRealtimeListeners();
      }
      this.markPendingChange();
    });

    // Coordinate startup sync & listeners through Firebase Auth state without duplicate blind boot reads
    try {
      auth.onAuthStateChanged((user) => {
        if (user) {
          const cb = this.getCircuitBreakerState();
          if (cb?.open && cb.reason === 'unauthenticated') {
            this.resetCircuitBreaker({ triggerSync: false });
          }
        }
        if (this.isCircuitBreakerOpen()) {
          this.lastBootUid = user?.uid || null;
          this.cleanupRealtimeListeners();
          this.clearRetryTimer();
          if (this.debounceTimer) {
            clearTimeout(this.debounceTimer);
            this.debounceTimer = null;
          }
          this.notify();
          return;
        }
        if (user) {
          const prevUid = this.lastBootUid;
          const switchedAccount = Boolean(prevUid && prevUid !== user.uid);
          this.lastBootUid = user.uid;
          if (this.isOnline) {
            setTimeout(() => {
              if (this.isCircuitBreakerOpen() || this.isSleeping) return;
              this.setupRealtimeListeners();
              void this.ensureSubscriptionPlansSynced();
              // Allow initial onSnapshot listener to prime the manifest first before deciding whether a pull/push is needed
              setTimeout(() => {
                if (this.isCircuitBreakerOpen() || !auth.currentUser || !this.isOnline || this.isSleeping) return;
                const activeScope = cleanSyncScopeId(storage.getActiveShopId() || 'branch_1');
                const needsInitialHandshake =
                  !this.manifestExistsByScope.has(activeScope) &&
                  !this.primedManifestScopes.has(activeScope);
                if (
                  (this.isLeaderTab || this.tryAcquireLeaderLease()) &&
                  (switchedAccount || needsInitialHandshake || this.hasMeaningfulUnsyncedChanges())
                ) {
                  this.triggerSync(400);
                }
                if (getPendingPublicInvoiceCountSync() > 0) {
                  flushPendingPublicInvoices().catch(() => {});
                }
              }, 2200);
            }, 300);
          }
        } else {
          this.lastBootUid = null;
          this.cleanupRealtimeListeners();
        }
      });
    } catch {}

    if (!this.isCircuitBreakerOpen() && !this.isSleeping) {
      this.setupRealtimeListeners();
    }
  }

  private enterSleepMode() {
    if (this.isSleeping) return;
    this.isSleeping = true;
    this.cleanupRealtimeListeners();
    this.notify();
  }

  private wakeFromSleepMode() {
    if (!this.isSleeping) return;
    this.isSleeping = false;
    this.lastUserActivityAtMs = Date.now();
    this.verifyOrReclaimLeaderLease();
    if (!this.isCircuitBreakerOpen() && auth.currentUser && this.isOnline) {
      this.setupRealtimeListeners();
      if (this.hasMeaningfulUnsyncedChanges() && !this.isSyncing && this.tryAcquireLeaderLease()) {
        this.triggerSync(500);
      }
    }
    this.notify();
  }

  private async ensureSubscriptionPlansSynced(): Promise<void> {
    if (this.isCircuitBreakerOpen() || !auth.currentUser || !this.isOnline) return;
    try {
      if (typeof localStorage !== 'undefined') {
        const lastMs = Number(localStorage.getItem(PLANS_LAST_FETCH_KEY) || 0);
        if (lastMs > 0 && Date.now() - lastMs < PLANS_CACHE_TTL_MS && storage.getSubscriptionPlans().length > 0) {
          this.skippedRedundantReads += 1;
          return;
        }
      }
    } catch {}
    await this.fetchSubscriptionPlansFromCloud();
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
      await storage.waitForIdbReady();
      let [items, watermarks] = await Promise.all([
        idbStorage.getPendingSyncQueue(),
        idbStorage.getAllSyncWatermarks(),
      ]);

      // Coalesce legacy per-action queue items (`pending_shop_mutation_X`, `pending_settings_update_X`, etc.)
      // into a single deterministic `pending_scope_${cleanScope}` entry per shop so counts never bloat.
      if (items.length > 1) {
        const byScope = new Map<string, typeof items>();
        for (const item of items) {
          const clean = cleanSyncScopeId(item.shopId || 'branch_1');
          const arr = byScope.get(clean) || [];
          arr.push(item);
          byScope.set(clean, arr);
        }
        const idsToDelete: string[] = [];
        for (const [clean, group] of byScope.entries()) {
          const canonicalId = `pending_scope_${clean}`;
          if (group.length > 1 || (group.length === 1 && group[0].id !== canonicalId)) {
            const latest = group.reduce((acc, cur) =>
              (cur.revision || 0) >= (acc.revision || 0) ? cur : acc
            );
            await idbStorage.enqueueSyncOperation({
              ...latest,
              id: canonicalId,
              shopId: latest.shopId || clean,
              status: 'pending',
            });
            for (const oldItem of group) {
              if (oldItem.id !== canonicalId) {
                idsToDelete.push(oldItem.id);
              }
            }
          }
        }
        if (idsToDelete.length > 0) {
          await idbStorage.removeSyncOperations(idsToDelete);
          items = await idbStorage.getPendingSyncQueue();
        }
      }

      const pubCount = getPendingPublicInvoiceCountSync();
      this.pendingQueueCount = items.length + pubCount;

      // Seed remote shard IDs & synced revisions across ALL scopes from durable watermarks
      for (const w of watermarks) {
        if (!w?.shopId) continue;
        const wClean = cleanSyncScopeId(w.shopId);
        if (Array.isArray(w.shardsMeta) && w.shardsMeta.length > 0) {
          if (!this.remoteManifestShardIdsByScope.has(wClean)) {
            const idSet = new Set(w.shardsMeta.map((s) => s.docId).filter(Boolean));
            if (idSet.size > 0) {
              this.remoteManifestShardIdsByScope.set(wClean, idSet);
              this.manifestExistsByScope.set(wClean, true);
            }
          }
          if (!this.remoteManifestShardChecksumsByScope.has(wClean)) {
            const csMap = new Map<string, string>();
            for (const s of w.shardsMeta) {
              if (s?.docId && s?.checksum) {
                csMap.set(s.docId, s.checksum);
              }
            }
            if (csMap.size > 0) {
              this.remoteManifestShardChecksumsByScope.set(wClean, csMap);
            }
          }
        }
        if (typeof w.lastSyncedRevision === 'number' && w.lastSyncedRevision > 0) {
          this.lastSyncedRevisionByScope.set(wClean, w.lastSyncedRevision);
        }
      }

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

      if (items.length > 0 || pubCount > 0) {
        this.hasPendingChanges = true;
        try {
          localStorage.setItem('quickline_pending_sync_v1', 'true');
        } catch {}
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
    if (!this.isOnline || this.isCircuitBreakerOpen()) {
      return;
    }
    if (this.retryAttemptCount >= MAX_TRANSIENT_AUTO_RETRIES) {
      this.tripCircuitBreaker({
        reason: 'repeated_failures',
        errorCode: 'max_retries_exceeded',
        errorMessage:
          this.error ||
          `Temporary sync cooldown (2m) after ${MAX_TRANSIENT_AUTO_RETRIES} transient attempts.`,
        cooldownMs: TRANSIENT_BREAKER_COOLDOWN_MS,
        requiresManualReset: false,
      });
      return;
    }
    const delayMs =
      RETRY_BACKOFF_MS[Math.min(this.retryAttemptCount, RETRY_BACKOFF_MS.length - 1)];
    this.retryAttemptCount += 1;
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      if (this.isCircuitBreakerOpen()) return;
      if (!this.isLeaderTab && !this.tryAcquireLeaderLease()) return;
      if (this.isOnline && !this.isSyncing && this.hasMeaningfulUnsyncedChanges()) {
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
    options?: { fromServer?: boolean; force?: boolean; purgeIfMissing?: boolean }
  ): Promise<ShopBranch | null> {
    if (!shopId || shopId === 'all') return null;
    if (this.isCircuitBreakerOpen()) {
      return storage.getAllShopsRaw().find((s) => s.id === shopId) || null;
    }

    const lastFetch = this.lastShopFetchAtMs.get(shopId) || 0;
    const hasLiveShopListener =
      this.currentListenedShopDocId === shopId &&
      Boolean(this.unsubscribeShopDoc) &&
      lastFetch > 0 &&
      Date.now() - lastFetch < 5 * 60 * 1000;
    if (!options?.force && (hasLiveShopListener || Date.now() - lastFetch < 30000)) {
      this.skippedRedundantReads += 1;
      return storage.getAllShopsRaw().find((s) => s.id === shopId) || null;
    }

    const existingPromise = this.shopFetchInFlight.get(shopId);
    if (existingPromise) {
      return await existingPromise;
    }

    const job = (async (): Promise<ShopBranch | null> => {
      try {
        await this.verifyServerClock();
        const shopRef = doc(db, 'shops', shopId);
        let snap;
        let confirmedFromServer = false;
        if (options?.fromServer && (typeof navigator === 'undefined' || navigator.onLine)) {
          try {
            snap = await getDocFromServer(shopRef);
            confirmedFromServer = true;
          } catch {
            snap = await getDoc(shopRef);
          }
        } else {
          snap = await getDoc(shopRef);
        }
        this.sessionCloudReads += 1;
        this.lastShopFetchAtMs.set(shopId, Date.now());
        if (!snap.exists()) {
          if (
            options?.purgeIfMissing &&
            shopId !== 'branch_1' &&
            (confirmedFromServer || !snap.metadata?.fromCache)
          ) {
            storage.handleRemoteShopDeleted(shopId);
            return null;
          }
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
        const classified = this.classifySyncFailure(err);
        if (classified.immediateTrip) {
          this.tripCircuitBreaker({
            reason: classified.reason,
            errorCode: classified.code,
            errorMessage: classified.message,
            requiresManualReset: true,
          });
        }
        console.warn(`fetchShopFromCloud note for ${shopId}:`, err);
        return storage.getAllShopsRaw().find((s) => s.id === shopId) || null;
      } finally {
        this.shopFetchInFlight.delete(shopId);
      }
    })();

    this.shopFetchInFlight.set(shopId, job);
    return await job;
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
    const remoteShardChecksums = new Map<string, string>();
    for (const s of shardsMeta) {
      if (s?.docId && s?.checksum) {
        remoteShardChecksums.set(s.docId, s.checksum);
      }
    }
    const manifestSig = `${Number(payload.revision) || 0}:${shardsMeta
      .map((s) => `${s.docId}:${s.checksum || ''}`)
      .filter(Boolean)
      .join(',')}`;
    const alreadySyncedExactManifest =
      this.lastPulledManifestSigByScope.get(cleanScope) === manifestSig &&
      storage.getAllShopsRaw().length > 0 &&
      (typeof localStorage === 'undefined' || Boolean(localStorage.getItem('quickline_phone_db_v1')));

    this.remoteManifestShardIdsByScope.set(cleanScope, remoteShardIdSet);
    this.remoteManifestShardChecksumsByScope.set(cleanScope, remoteShardChecksums);
    this.manifestExistsByScope.set(cleanScope, true);
    this.persistSyncedShardIds(cleanScope, remoteShardIdSet, true, undefined, manifestSig, remoteShardChecksums);

    if (manifestData.ownerId) {
      this.cachedOwnerIdByDoc.set(getManifestDocId(targetScopeId), manifestData.ownerId);
    }

    this.updateDiagnosticsFromManifest({
      shardsMeta,
      maxShardEstimatedBytes: payload.maxShardEstimatedBytes,
      publishedAt: payload.publishedAt || manifestData.updatedAt || null,
    });

    const senderClientId = payload._syncMeta?.clientId;
    if ((senderClientId && senderClientId === this.clientId) || alreadySyncedExactManifest) {
      if (alreadySyncedExactManifest) {
        this.skippedRedundantReads += shardsMeta.length;
      }
      this.lastPulledManifestSigByScope.set(cleanScope, manifestSig);
      return { updated: false };
    }

    const shardPayloads: Array<Record<string, any>> = [];
    const missingMeta: ShardMetaEntry[] = [];

    for (const meta of shardsMeta) {
      if (!meta?.docId) continue;
      const memHit = this.inMemoryShardCache.get(meta.docId);
      const memMatches =
        memHit &&
        (!meta.checksum ||
          memHit.checksum === meta.checksum ||
          (!memHit.checksum && meta.docId.endsWith(`_${meta.checksum}`)));
      if (memMatches && memHit) {
        shardPayloads.push(memHit.collections);
        this.skippedRedundantReads += 1;
        continue;
      }
      const idbHit = await idbStorage.getCachedShard(meta.docId, meta.checksum);
      if (idbHit) {
        this.inMemoryShardCache.set(meta.docId, {
          checksum: meta.checksum,
          collections: idbHit,
        });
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
            const snap = await this.withTimeout(
              getDoc(ref),
              FIRESTORE_OP_TIMEOUT_MS,
              `Shard read (${meta.docId})`
            );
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
          const resolvedChecksum = entry.meta.checksum || sData?.payload?.checksum;
          this.inMemoryShardCache.set(entry.meta.docId, {
            checksum: resolvedChecksum,
            collections,
          });
          void idbStorage.saveCachedShard(cleanScope, entry.meta.docId, collections, resolvedChecksum);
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

    this.lastPulledManifestSigByScope.set(cleanScope, manifestSig);
    this.persistSyncedShardIds(cleanScope, remoteShardIdSet, true, undefined, manifestSig, remoteShardChecksums);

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
    if (this.isCircuitBreakerOpen()) {
      throw new Error('Blocked sharded push: Sync Circuit Breaker is active.');
    }
    const { targetShopId, revision, ownerId, userEmail, nowIso } = params;
    const cleanScope = cleanSyncScopeId(targetShopId);
    const manifestDocId = getManifestDocId(targetShopId);

    const rawScopeData = storage.getShopDataForSync(targetShopId);
    const scopeData = { ...rawScopeData };
    if (scopeData.settings && typeof scopeData.settings === 'object') {
      const sCopy = { ...scopeData.settings };
      if (sCopy.logoUrl && sCopy.logo) delete sCopy.logo;
      if (sCopy.qrCodeUrl && sCopy.qrCode) delete sCopy.qrCode;
      scopeData.settings = sCopy;
    }
    if (Array.isArray(scopeData.branches)) {
      const stripMediaOnBranch = targetShopId !== 'all' || scopeData.branches.length <= 1;
      scopeData.branches = scopeData.branches.map((b: any) => {
        if (!b || typeof b !== 'object') return b;
        const bCopy: any = { ...b };
        if (stripMediaOnBranch) {
          delete bCopy.logo;
          delete bCopy.logoUrl;
        }
        if (bCopy.settings && typeof bCopy.settings === 'object') {
          const bsCopy: any = { ...bCopy.settings };
          if (stripMediaOnBranch) {
            delete bsCopy.logo;
            delete bsCopy.logoUrl;
            delete bsCopy.qrCode;
            delete bsCopy.qrCodeUrl;
          } else {
            if (bsCopy.logoUrl && bsCopy.logo) delete bsCopy.logo;
            if (bsCopy.qrCodeUrl && bsCopy.qrCode) delete bsCopy.qrCode;
          }
          bCopy.settings = bsCopy;
        }
        return bCopy;
      });
    }
    const plan = buildShardedSnapshotPlan(targetShopId, scopeData, revision);

    // Pre-flight guard: verify every shard AND the manifest fit safely below Firestore's 1,048,576 byte limit
    for (const shard of plan.shards) {
      if (shard.estimatedBytes >= MAX_SAFE_FIRESTORE_DOC_BYTES) {
        throw new Error(
          `Shard ${shard.docId} estimated size (${shard.estimatedBytes} bytes) exceeds safe shard limit.`
        );
      }
    }

    let previousRemoteShardIds = this.remoteManifestShardIdsByScope.get(cleanScope);
    let previousRemoteChecksums = this.remoteManifestShardChecksumsByScope.get(cleanScope);
    if (!previousRemoteShardIds || !previousRemoteChecksums || previousRemoteChecksums.size === 0) {
      const watermark = await idbStorage.getSyncWatermark(cleanScope).catch(() => null);
      if (watermark && Array.isArray(watermark.shardsMeta) && watermark.shardsMeta.length > 0) {
        previousRemoteShardIds = new Set(watermark.shardsMeta.map((s) => s.docId).filter(Boolean));
        previousRemoteChecksums = new Map<string, string>();
        for (const s of watermark.shardsMeta) {
          if (s?.docId && s?.checksum) {
            previousRemoteChecksums.set(s.docId, s.checksum);
          }
        }
        this.remoteManifestShardIdsByScope.set(cleanScope, previousRemoteShardIds);
        this.remoteManifestShardChecksumsByScope.set(cleanScope, previousRemoteChecksums);
        this.manifestExistsByScope.set(cleanScope, true);
      } else {
        // One lightweight manifest lookup prevents blind shard rewrites when RAM metadata was cleared
        try {
          const existingManifestSnap = await getDoc(doc(db, 'store_sync', manifestDocId));
          this.sessionCloudReads += 1;
          if (existingManifestSnap.exists()) {
            const mPayload = existingManifestSnap.data()?.payload;
            const ids: string[] = Array.isArray(mPayload?.shardIds)
              ? mPayload.shardIds
              : Array.isArray(mPayload?.shardsMeta)
              ? mPayload.shardsMeta.map((s: any) => s?.docId).filter(Boolean)
              : [];
            previousRemoteShardIds = new Set(ids);
            previousRemoteChecksums = new Map<string, string>();
            if (Array.isArray(mPayload?.shardsMeta)) {
              for (const s of mPayload.shardsMeta) {
                if (s?.docId && s?.checksum) {
                  previousRemoteChecksums.set(s.docId, s.checksum);
                }
              }
            }
            this.remoteManifestShardIdsByScope.set(cleanScope, previousRemoteShardIds);
            this.remoteManifestShardChecksumsByScope.set(cleanScope, previousRemoteChecksums);
            this.manifestExistsByScope.set(cleanScope, true);
            this.persistSyncedShardIds(
              cleanScope,
              previousRemoteShardIds,
              true,
              undefined,
              undefined,
              previousRemoteChecksums
            );
          } else {
            this.manifestExistsByScope.set(cleanScope, false);
          }
        } catch (probeErr) {
          const classified = this.classifySyncFailure(probeErr);
          if (classified.immediateTrip) {
            throw probeErr;
          }
        }
      }
    }

    const shardsToWrite =
      previousRemoteShardIds && previousRemoteChecksums && previousRemoteChecksums.size > 0
        ? plan.shards.filter((s) => previousRemoteChecksums!.get(s.docId) !== s.checksum)
        : plan.shards;

    const manifestAlreadyKnown = this.manifestExistsByScope.get(cleanScope) === true;
    const sameShardsAsRemote =
      Boolean(previousRemoteShardIds) &&
      Boolean(previousRemoteChecksums && previousRemoteChecksums.size > 0) &&
      shardsToWrite.length === 0 &&
      previousRemoteShardIds!.size === plan.shards.length &&
      plan.shards.every(
        (s) =>
          previousRemoteShardIds!.has(s.docId) &&
          previousRemoteChecksums!.get(s.docId) === s.checksum
      );

    if (sameShardsAsRemote && manifestAlreadyKnown) {
      this.lastSyncedRevisionByScope.set(cleanScope, revision);
      this.persistSyncedShardIds(
        cleanScope,
        previousRemoteShardIds!,
        true,
        revision,
        undefined,
        previousRemoteChecksums
      );
      return {
        shardsCount: plan.totalShards,
        maxShardBytes: plan.maxShardEstimatedBytes,
      };
    }

    const committedShardIds = new Set<string>(previousRemoteShardIds ? Array.from(previousRemoteShardIds) : []);
    const committedChecksums = new Map<string, string>(
      previousRemoteChecksums ? Array.from(previousRemoteChecksums.entries()) : []
    );

    // Step 1: Write ONLY changed/new shards IN PLACE BEFORE updating manifest, persisting progress incrementally
    for (let i = 0; i < shardsToWrite.length; i += SHARD_WRITE_CONCURRENCY) {
      if (this.isCircuitBreakerOpen() || wasQuotaErrorObservedRecently(120_000)) {
        throw new Error(getLastQuotaObservedMessage() || 'Aborted sharded push because Sync Circuit Breaker activated.');
      }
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
            await this.withTimeout(
              setDoc(doc(db, 'store_sync', shard.docId), shardDoc),
              FIRESTORE_OP_TIMEOUT_MS,
              `Shard write (${shard.docId})`
            );
            this.sessionCloudWrites += 1;
            this.recordAutoSyncWriteBytes(verifiedBytes);
            committedShardIds.add(shard.docId);
            committedChecksums.set(shard.docId, shard.checksum);
            this.remoteManifestShardIdsByScope.set(cleanScope, new Set(committedShardIds));
            this.remoteManifestShardChecksumsByScope.set(cleanScope, new Map(committedChecksums));
            this.persistSyncedShardIds(
              cleanScope,
              committedShardIds,
              this.manifestExistsByScope.get(cleanScope) === true,
              this.lastSyncedRevisionByScope.get(cleanScope),
              undefined,
              committedChecksums
            );
            this.inMemoryShardCache.set(shard.docId, {
              checksum: shard.checksum,
              collections: shard.collections,
            });
            void idbStorage.saveCachedShard(cleanScope, shard.docId, shard.collections, shard.checksum);
          } catch (err) {
            const classified = this.classifySyncFailure(err);
            if (classified.immediateTrip || classified.reason === 'timeout') {
              throw err;
            }
            handleFirestoreError(err, OperationType.WRITE, `store_sync/${shard.docId}`);
          }
        })
      );
    }

    // Cache skipped unchanged shard collections locally too
    for (const shard of plan.shards) {
      const mem = this.inMemoryShardCache.get(shard.docId);
      if (!mem || mem.checksum !== shard.checksum) {
        this.inMemoryShardCache.set(shard.docId, {
          checksum: shard.checksum,
          collections: shard.collections,
        });
        void idbStorage.saveCachedShard(cleanScope, shard.docId, shard.collections, shard.checksum);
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
      await this.withTimeout(
        setDoc(doc(db, 'store_sync', manifestDocId), manifestDoc),
        FIRESTORE_OP_TIMEOUT_MS,
        `Manifest publish (${manifestDocId})`
      );
      this.sessionCloudWrites += 1;
      this.recordAutoSyncWriteBytes(manifestBytes);
    } catch (err) {
      const classified = this.classifySyncFailure(err);
      if (classified.immediateTrip || classified.reason === 'timeout') {
        throw err;
      }
      handleFirestoreError(err, OperationType.WRITE, `store_sync/${manifestDocId}`);
    }

    this.cachedOwnerIdByDoc.set(manifestDocId, ownerId);
    const activeSet = new Set(plan.shards.map((s) => s.docId));

    // Step 3: Prune obsolete orphaned shards asynchronously (bounded, aborting immediately on quota error)
    // after manifest commit so slow deletes never stall an already-committed manifest push.
    if (previousRemoteShardIds && previousRemoteShardIds.size > 0 && !this.isCircuitBreakerOpen()) {
      const obsoleteIds = Array.from(previousRemoteShardIds).filter((id) => !activeSet.has(id));
      if (obsoleteIds.length > 0) {
        void (async () => {
          const CLEANUP_BATCH = 3;
          for (let idx = 0; idx < obsoleteIds.length; idx += CLEANUP_BATCH) {
            if (this.isCircuitBreakerOpen()) break;
            const batch = obsoleteIds.slice(idx, idx + CLEANUP_BATCH);
            await Promise.allSettled(
              batch.map(async (oldId) => {
                if (this.isCircuitBreakerOpen()) return;
                try {
                  await this.withTimeout(
                    deleteDoc(doc(db, 'store_sync', oldId)),
                    8000,
                    `Orphan cleanup (${oldId})`
                  );
                  this.sessionCloudWrites += 1;
                  this.recordAutoSyncWriteBytes(plan.maxShardEstimatedBytes || 4096);
                  this.inMemoryShardCache.delete(oldId);
                } catch (delErr) {
                  const classified = this.classifySyncFailure(delErr);
                  if (classified.immediateTrip) {
                    this.tripCircuitBreaker({
                      reason: classified.reason,
                      errorCode: classified.code,
                      errorMessage: classified.message,
                      requiresManualReset: true,
                    });
                  }
                }
              })
            );
          }
        })();
      }
    }

    const pushedManifestSig = `${revision}:${plan.shards
      .map((s) => `${s.docId}:${s.checksum}`)
      .join(',')}`;
    const activeChecksums = new Map<string, string>(
      plan.shards.map((s) => [s.docId, s.checksum])
    );
    this.remoteManifestShardIdsByScope.set(cleanScope, activeSet);
    this.remoteManifestShardChecksumsByScope.set(cleanScope, activeChecksums);
    this.manifestExistsByScope.set(cleanScope, true);
    this.lastSyncedRevisionByScope.set(cleanScope, revision);
    this.lastPulledManifestSigByScope.set(cleanScope, pushedManifestSig);
    this.persistSyncedShardIds(cleanScope, activeSet, true, revision, pushedManifestSig, activeChecksums);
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
    if (this.isSleeping) {
      this.cleanupRealtimeListeners();
      return;
    }
    if (this.isCircuitBreakerOpen()) {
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

    // Real-time /shops/{shopId} listener stays active while tab is awake (even when expired/suspended)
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
            this.lastShopFetchAtMs.set(activeShopId, Date.now());
            const fromCache = Boolean(snap.metadata?.fromCache);
            if (!snap.exists()) {
              if (!isSuper && activeShopId && activeShopId !== 'branch_1' && !fromCache) {
                storage.handleRemoteShopDeleted(activeShopId);
                this.cleanupRealtimeListeners();
                if (typeof window !== 'undefined') {
                  window.dispatchEvent(
                    new CustomEvent('quickbill-force-revoke-session', {
                      detail: {
                        reason: 'Access Denied: This shop has been deleted or removed by the Super Admin.',
                      },
                    })
                  );
                }
              }
              return;
            }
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
            } else if (!isSuper && nextInfo.blockReason === 'deactivated') {
              this.cleanupRealtimeListeners();
              if (typeof window !== 'undefined') {
                window.dispatchEvent(
                  new CustomEvent('quickbill-force-revoke-session', {
                    detail: {
                      reason:
                        'Access Denied: This shop is currently deactivated. Please contact your system administrator.',
                    },
                  })
                );
              }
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
            const classified = this.classifySyncFailure(err);
            const activeBlocked = !storage.isSuperAdmin() && Boolean(storage.getBlockedShopLicenseForUser()?.isBlocked);
            if (classified.immediateTrip && auth.currentUser && !activeBlocked) {
              this.tripCircuitBreaker({
                reason: classified.reason,
                errorCode: classified.code,
                errorMessage: classified.message,
                requiresManualReset: true,
              });
            }
            console.warn('Real-time shop license listener note:', err?.message || err);
          }
        );
      } catch (err) {
        console.warn('Shop doc listener setup note:', err);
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
            this.manifestExistsByScope.set(cleanShopId, false);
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
          const classified = this.classifySyncFailure(error);
          const activeBlocked = !storage.isSuperAdmin() && Boolean(storage.getBlockedShopLicenseForUser()?.isBlocked);
          if (classified.immediateTrip && auth.currentUser && !activeBlocked) {
            this.tripCircuitBreaker({
              reason: classified.reason,
              errorCode: classified.code,
              errorMessage: classified.message,
              requiresManualReset: true,
            });
          }
          console.warn('Real-time manifest listener note:', error?.message || error);
        }
      );

      // Super Admin listens to global consolidated v4 manifest only when multi-branch mode is active
      if (storage.isSuperAdmin() && cleanShopId !== 'all' && storage.getAllShopsRaw().length > 1) {
        const globalManifestId = getManifestDocId('all');
        const globalManifestRef = doc(db, 'store_sync', globalManifestId);
        this.unsubscribeGlobalSnapshot = onSnapshot(
          globalManifestRef,
          async (snap) => {
            this.primedManifestScopes.add('all');
            this.sessionCloudReads += 1;

            if (!snap.exists()) return;
            const data = snap.data();
            if (data?.ownerId) {
              this.cachedOwnerIdByDoc.set(globalManifestId, data.ownerId);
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
            const classified = this.classifySyncFailure(error);
            if (classified.immediateTrip) {
              this.tripCircuitBreaker({
                reason: classified.reason,
                errorCode: classified.code,
                errorMessage: classified.message,
                requiresManualReset: true,
              });
            }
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
    const cb = this.getCircuitBreakerState();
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
      circuitBreakerOpen: Boolean(cb?.open),
      circuitBreakerReason: cb?.reason || null,
      circuitBreakerMessage: cb?.errorMessage || null,
      circuitBreakerOpenedAt: cb?.openedAtMs ? new Date(cb.openedAtMs).toISOString() : null,
      circuitBreakerCooldownUntil: cb?.cooldownUntilMs ? new Date(cb.cooldownUntilMs).toISOString() : null,
      isLeaderTab: this.isLeaderTab,
      isSleeping: this.isSleeping,
      error: this.error,
    };
  }

  public markPendingChange(
    actionType: 'shop_mutation' | 'settings_update' | 'deletion' | 'full_sync' = 'shop_mutation',
    summary: string = 'Local shop record update'
  ) {
    if (storage.shouldSuppressSyncEnqueue()) return;
    this.hasPendingChanges = true;
    const mutatedShops = storage.consumeMutatedShopScopes();
    const activeShopId = storage.getActiveShopId() || 'branch_1';
    const targetShopsToQueue =
      cleanSyncScopeId(activeShopId) === 'all' && mutatedShops.length > 0
        ? mutatedShops
        : [activeShopId];
    const revision = storage.getLocalRevision();
    const nowIso = new Date().toISOString();

    this.pendingQueueCount = Math.max(targetShopsToQueue.length, this.pendingQueueCount);
    try {
      localStorage.setItem('quickline_pending_sync_v1', 'true');
    } catch {}
    this.notify();

    // Persist operation durably in IndexedDB sync_queue so it survives full app restart offline
    void Promise.all(
      targetShopsToQueue.map((shopScope) => {
        const cleanScope = cleanSyncScopeId(shopScope);
        const opId = `pending_scope_${cleanScope}`;
        return idbStorage.enqueueSyncOperation({
          id: opId,
          shopId: shopScope,
          actionType,
          summary,
          revision,
          queuedAt: nowIso,
          updatedAt: nowIso,
          attempts: 0,
          status: 'pending',
        });
      })
    ).then(async () => {
      const queued = await idbStorage.getPendingSyncQueue();
      this.pendingQueueCount = queued.length + getPendingPublicInvoiceCountSync();
      this.notify();
    });

    if (this.isOnline && !this.isCircuitBreakerOpen()) {
      this.triggerSync(actionType === 'deletion' ? 10_000 : AUTO_BATCH_DEBOUNCE_MS);
    }
  }

  public triggerSync(
    delayMs: number = 0,
    options?: { forcePull?: boolean; manualUserTrigger?: boolean }
  ) {
    if (!options?.manualUserTrigger && this.isCircuitBreakerOpen()) {
      return;
    }
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }
    if (options?.forcePull) {
      this.pendingForcePull = true;
    }
    const manualUserTrigger = Boolean(options?.manualUserTrigger);
    let effectiveDelay = delayMs;
    if (!manualUserTrigger && this.lastAutoPushCompletedAtMs > 0) {
      const elapsed = Date.now() - this.lastAutoPushCompletedAtMs;
      if (elapsed < MIN_AUTO_PUSH_GAP_MS) {
        effectiveDelay = Math.max(effectiveDelay, MIN_AUTO_PUSH_GAP_MS - elapsed);
      }
    }
    if (effectiveDelay > 0) {
      this.debounceTimer = setTimeout(() => {
        this.debounceTimer = null;
        if (!manualUserTrigger && this.isCircuitBreakerOpen()) return;
        const forcePull = this.pendingForcePull;
        this.pendingForcePull = false;
        void this.syncWithFirebase({ forcePull, manualUserTrigger });
      }, effectiveDelay);
    } else {
      const forcePull = this.pendingForcePull;
      this.pendingForcePull = false;
      void this.syncWithFirebase({ forcePull, manualUserTrigger });
    }
  }

  /**
   * Multi-device bi-directional sharded sync with Firestore:
   * - Never writes >1 MB documents; splits data atomically across deterministic sub-750KB v4 shards + manifest.
   * - Consumes and acknowledges existing IndexedDB sync_queue items incrementally as each scope commits.
   */
  public async syncWithFirebase(options?: {
    forcePull?: boolean;
    manualUserTrigger?: boolean;
  }): Promise<{ success: boolean; error?: string }> {
    const forcePull = Boolean(options?.forcePull);
    const manualUserTrigger = Boolean(options?.manualUserTrigger);
    if (manualUserTrigger) {
      this.lastUserActivityAtMs = Date.now();
      if (this.isSleeping) {
        this.isSleeping = false;
      }
    }

    let cbState = this.getCircuitBreakerState();
    if (cbState?.open) {
      const autoRecoverableOnManual =
        manualUserTrigger &&
        (this.isTransientBreakerReason(cbState.reason) ||
          (cbState.reason === 'unauthenticated' && Boolean(auth.currentUser)));
      if (autoRecoverableOnManual) {
        this.resetCircuitBreaker({ triggerSync: false });
        cbState = null;
      } else {
        return {
          success: false,
          error: `Sync Circuit Breaker is OPEN (${cbState.reason}). ${
            this.isTransientBreakerReason(cbState.reason)
              ? 'Auto-recovery scheduled shortly.'
              : 'Reset manually in Backup & Restore after resolving quota/permissions.'
          }`,
        };
      }
    }

    if (!manualUserTrigger && !this.isLeaderTab && !this.tryAcquireLeaderLease()) {
      return {
        success: false,
        error: 'Background sync is currently managed by another active tab.',
      };
    }

    if (manualUserTrigger && !this.isLeaderTab) {
      this.forceClaimLeaderLease();
    }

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

    if (!manualUserTrigger) {
      if (!this.enforceAutoSyncRateGuard()) {
        return {
          success: false,
          error: 'Auto-sync temporarily paused by Quota Rate Guard.',
        };
      }
      this.lastAutoAttemptRev = storage.getLocalRevision();
      this.lastAutoAttemptAtMs = Date.now();
    }

    this.currentSyncIsManual = manualUserTrigger;
    this.isSyncing = true;
    this.error = null;
    this.notify();

    const queuedBeforeSync = await idbStorage.getPendingSyncQueue();
    const hadPendingChanges = this.hasPendingChanges || queuedBeforeSync.length > 0;
    const activeShopIdAtStart = storage.getActiveShopId() || 'branch_1';
    const registeredShopsAtStart = storage.getAllShopsRaw();
    const isMultiShopAtStart = registeredShopsAtStart.length > 1;
    const pushedCleanScopes = new Set<string>();
    const revisionAtPushStart = storage.getLocalRevision();
    const pushSnapshotAtIso = new Date().toISOString();
    let shopManifestExists = false;
    let globalManifestExists = false;
    let pullSuccessful = false;

    const flushClearedQueuedScopes = async () => {
      if (queuedBeforeSync.length === 0) return;
      const currentLiveQueue = await idbStorage.getPendingSyncQueue();
      const liveById = new Map(currentLiveQueue.map((item) => [item.id, item]));
      const activeShopIds = new Set(storage.getAllShopsRaw().map((b) => cleanSyncScopeId(b.id)));

      const idsToClear = queuedBeforeSync
        .filter((item) => {
          const itemCleanScope = cleanSyncScopeId(item.shopId || activeShopIdAtStart || 'branch_1');
          const isStaleDeletedBranch =
            itemCleanScope !== 'all' && activeShopIds.size > 0 && !activeShopIds.has(itemCleanScope);
          const isRedundantSingleShopAll =
            itemCleanScope === 'all' && !isMultiShopAtStart && cleanSyncScopeId(activeShopIdAtStart) !== 'all';
          const scopeWasPushed =
            pushedCleanScopes.has(itemCleanScope) ||
            pushedCleanScopes.has('all') ||
            isStaleDeletedBranch ||
            isRedundantSingleShopAll;
          if (!scopeWasPushed) return false;

          const liveItem = liveById.get(item.id);
          if (liveItem && liveItem.updatedAt && liveItem.updatedAt > pushSnapshotAtIso) {
            return false;
          }
          return (item.revision || 0) <= revisionAtPushStart || item.queuedAt <= pushSnapshotAtIso;
        })
        .map((item) => item.id);

      if (idsToClear.length > 0) {
        await idbStorage.removeSyncOperations(idsToClear);
      }
    };

    const syncWorker = async (): Promise<{ success: boolean; error?: string }> => {
      const activeShopId = activeShopIdAtStart;
      const cleanShopId = cleanSyncScopeId(activeShopId);
      const isSuper = storage.isSuperAdmin();

      const shopManifestId = getManifestDocId(activeShopId);
      const globalManifestId = getManifestDocId('all');
      const cachedShopWatermark: ShopSyncWatermark | null = await idbStorage.getSyncWatermark(cleanShopId);
      let existingOwnerId: string | null =
        this.cachedOwnerIdByDoc.get(shopManifestId) || cachedShopWatermark?.ownerId || null;
      let existingGlobalOwnerId: string | null =
        this.cachedOwnerIdByDoc.get(globalManifestId) || null;

      const manifestConfirmedMissing =
        this.primedManifestScopes.has(cleanShopId) && this.manifestExistsByScope.get(cleanShopId) === false;
      const canSkipShopPull =
        !forcePull &&
        (manifestConfirmedMissing ||
          (this.primedManifestScopes.has(cleanShopId) &&
            Boolean(existingOwnerId) &&
            this.remoteManifestShardIdsByScope.has(cleanShopId)));

      // 1. PULL FROM FIRESTORE (v4 manifest + changed shards only)
      try {
        if (canSkipShopPull) {
          pullSuccessful = true;
          shopManifestExists = !manifestConfirmedMissing;
          this.skippedRedundantReads += 1;
        } else {
          const shopManifestRef = doc(db, 'store_sync', shopManifestId);
          const shopManifestSnap = await this.withTimeout(
            getDoc(shopManifestRef),
            FIRESTORE_OP_TIMEOUT_MS,
            `Manifest read (${shopManifestId})`
          );
          this.sessionCloudReads += 1;
          this.lastPullTime = new Date();
          this.primedManifestScopes.add(cleanShopId);
          pullSuccessful = true;

          if (shopManifestSnap.exists()) {
            shopManifestExists = true;
            this.manifestExistsByScope.set(cleanShopId, true);
            const mData = shopManifestSnap.data();
            if (mData) {
              existingOwnerId = mData.ownerId || existingOwnerId;
              await this.pullShardsFromManifest(activeShopId, mData, {
                protectLocalSettings: hadPendingChanges,
                hasPendingLocalChanges: hadPendingChanges,
              });
            }
          } else {
            this.manifestExistsByScope.set(cleanShopId, false);
          }
        }

        // Super Admin pulls global consolidated v4 manifest only in multi-branch setups (or manual recovery when shop manifest doesn't exist)
        const shouldPullGlobalScope =
          isSuper && (isMultiShopAtStart || cleanShopId === 'all' || (!shopManifestExists && forcePull));
        if (shouldPullGlobalScope) {
          const globalConfirmedMissing =
            this.primedManifestScopes.has('all') && this.manifestExistsByScope.get('all') === false;
          const canSkipGlobalPull =
            !forcePull &&
            (globalConfirmedMissing ||
              (this.primedManifestScopes.has('all') &&
                Boolean(existingGlobalOwnerId) &&
                this.remoteManifestShardIdsByScope.has('all')));

          if (canSkipGlobalPull) {
            globalManifestExists = !globalConfirmedMissing;
            this.skippedRedundantReads += 1;
          } else {
            const globalManifestRef = doc(db, 'store_sync', globalManifestId);
            const globalManifestSnap = await this.withTimeout(
              getDoc(globalManifestRef),
              FIRESTORE_OP_TIMEOUT_MS,
              `Global manifest read (${globalManifestId})`
            );
            this.sessionCloudReads += 1;
            this.primedManifestScopes.add('all');

            if (globalManifestSnap.exists()) {
              globalManifestExists = true;
              this.manifestExistsByScope.set('all', true);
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
              this.manifestExistsByScope.set('all', false);
            }
          }

          // When Super Admin is actively viewing Global Overview ('all'), pull any unprimed branch manifests
          // so all shops' sales/repairs/inventory remain visible even though manifest_v4_all stays lean.
          if (cleanShopId === 'all') {
            const extraBranches = storage.getAllShopsRaw().filter((b) => b.id && b.id !== 'all');
            for (const br of extraBranches) {
              if (this.isCircuitBreakerOpen()) break;
              const brClean = cleanSyncScopeId(br.id);
              const brKnownOwner = this.cachedOwnerIdByDoc.get(getManifestDocId(br.id));
              const brAlreadyPrimed =
                !forcePull &&
                this.primedManifestScopes.has(brClean) &&
                (this.manifestExistsByScope.get(brClean) === false ||
                  (Boolean(brKnownOwner) && this.remoteManifestShardIdsByScope.has(brClean)));
              if (brAlreadyPrimed) {
                this.skippedRedundantReads += 1;
                continue;
              }
              try {
                const brSnap = await this.withTimeout(
                  getDoc(doc(db, 'store_sync', getManifestDocId(br.id))),
                  FIRESTORE_OP_TIMEOUT_MS,
                  `Branch manifest read (${br.id})`
                );
                this.sessionCloudReads += 1;
                this.primedManifestScopes.add(brClean);
                if (brSnap.exists()) {
                  this.manifestExistsByScope.set(brClean, true);
                  const brData = brSnap.data();
                  if (brData) {
                    await this.pullShardsFromManifest(br.id, brData, {
                      protectLocalSettings: hadPendingChanges,
                      hasPendingLocalChanges: hadPendingChanges,
                    });
                  }
                } else {
                  this.manifestExistsByScope.set(brClean, false);
                }
              } catch (brErr) {
                console.warn(`Branch pull skipped for ${br.id}:`, brErr);
              }
            }
          }
        }
      } catch (pullErr: any) {
        pullSuccessful = false;
        console.warn('Sync pull error:', pullErr?.message || pullErr);
        const pullErrWrapped: any = new Error(
          `Cloud read failed: ${pullErr?.message || 'Unable to verify cloud data'}`
        );
        pullErrWrapped.code = pullErr?.code;
        throw pullErrWrapped;
      }

      if (this.isCircuitBreakerOpen()) {
        return { success: false, error: 'Sync aborted because Circuit Breaker is active.' };
      }

      // 2. PUSH SHARDED V4 SNAPSHOTS TO FIRESTORE (STRICT ENTRY-ONLY WRITES)
      // Never auto-push on boot, login, empty/reset store, or idle visibility changes when no local entry occurred.
      const registeredShops = storage.getAllShopsRaw();
      const hasExplicitGlobalQueueOp = queuedBeforeSync.some((q) => {
        const sc = cleanSyncScopeId(q.shopId || '');
        return sc === 'all' || q.actionType === 'deletion' || q.actionType === 'full_sync';
      });
      const shouldPushGlobalScope =
        isSuper &&
        (hasExplicitGlobalQueueOp ||
          this.manifestExistsByScope.get('all') !== true ||
          (manualUserTrigger && registeredShops.length > 1));
      const hasAnyDataOrChanges =
        hadPendingChanges ||
        (manualUserTrigger &&
          (registeredShops.length > 1 ||
            storage.getCleanDataVerificationCounts().totalBusinessRecords > 0));
      const shouldPush = pullSuccessful && hasAnyDataOrChanges && (hadPendingChanges || manualUserTrigger);

      if (shouldPush && auth.currentUser) {
        const currentUid = auth.currentUser.uid;
        const ownerId = existingOwnerId || currentUid;
        const currentUserEmail = auth.currentUser.email || storage.getActiveUser()?.email || '';
        const nowIso = new Date().toISOString();

        const pendingShopIds = new Set<string>();
        if (cleanShopId !== 'all' && registeredShops.some((b) => b.id === activeShopId)) {
          pendingShopIds.add(activeShopId);
        }
        for (const qItem of queuedBeforeSync) {
          if (qItem.shopId && qItem.shopId !== 'all' && registeredShops.some((b) => b.id === qItem.shopId)) {
            pendingShopIds.add(qItem.shopId);
          } else if (!qItem.shopId && cleanShopId !== 'all' && registeredShops.some((b) => b.id === activeShopId)) {
            pendingShopIds.add(activeShopId);
          }
        }
        if (pendingShopIds.size === 0 && cleanShopId === 'all' && (hadPendingChanges || manualUserTrigger) && registeredShops.length > 0) {
          const fallbackShop = storage.resolveNewItemShopId();
          if (fallbackShop && registeredShops.some((b) => b.id === fallbackShop)) {
            pendingShopIds.add(fallbackShop);
          }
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

        // Flush shop queue items immediately before publishing global overview
        await flushClearedQueuedScopes();

        // Publish lean shared org/catalog/tombstones 'all' snapshot ONLY when global/multi-shop action occurred
        if (shouldPushGlobalScope) {
          const resolvedGlobalOwner = existingGlobalOwnerId || ownerId;
          await this.pushShardedScope({
            targetShopId: 'all',
            revision: revisionAtPushStart,
            ownerId: resolvedGlobalOwner,
            userEmail: currentUserEmail,
            nowIso,
          });
          pushedCleanScopes.add('all');
          await flushClearedQueuedScopes();
        }
        if (pushedCleanScopes.size > 0) {
          this.lastAutoPushCompletedAtMs = Date.now();
        }
      }

      // Flush any queued offline public QR invoices & deletions (discards stale queued publishes for deleted sales)
      const activeSalesForCleanup = storage.getAllSalesRaw();
      try {
        await flushPendingPublicInvoices({ activeSales: activeSalesForCleanup });
      } catch {
        // Pending public invoices remain safely queued for the next pass
      }

      // Propagate any cross-device public_invoices deletion markers once per receipt ID
      try {
        await this.flushDeletedPublicInvoiceMarkers(activeShopId, isSuper);
      } catch {
        // Non-fatal; retried on next sync
      }

      await flushClearedQueuedScopes();

      const remainingQueue = await idbStorage.getPendingSyncQueue();
      const remainingPublic = getPendingPublicInvoiceCountSync();
      this.pendingQueueCount = remainingQueue.length + remainingPublic;

      this.lastSyncTime = new Date();
      this.error = null;
      this.consecutiveFailureCount = 0;
      this.consecutiveTimeoutCount = 0;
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
      setTimeout(() => {
        const err: any = new Error('Cloud sync request timed out (>90000ms).');
        err.code = 'timeout';
        reject(err);
      }, 90000)
    );

    const executeSync = async (): Promise<{ success: boolean; error?: string }> => {
      try {
        return await Promise.race([syncWorker(), timeoutLimit]);
      } catch (err: any) {
        // Clear any shop scopes whose manifest push already succeeded before a secondary failure
        await flushClearedQueuedScopes().catch(() => {});

        const classified = this.classifySyncFailure(err);
        const errMsg = classified.message || 'Sync encountered a cloud error.';
        console.warn('Firebase sync halted/deferred:', errMsg);

        this.consecutiveFailureCount += 1;
        if (classified.reason === 'timeout') {
          this.consecutiveTimeoutCount += 1;
          // If Firestore WebChannel/IndexedDB cache repeatedly hangs while browser reports online,
          // mark Firestore IDB cache for clean recovery on next boot without touching user auth/POS data.
          if (this.consecutiveTimeoutCount >= 2) {
            markFirestoreCacheForRecovery();
          }
        }
        this.error = errMsg;

        const remainingAfterPartial = await idbStorage.getPendingSyncQueue();
        const remainingIds = remainingAfterPartial.map((q) => q.id);
        this.hasPendingChanges = remainingAfterPartial.length > 0;
        this.pendingQueueCount = remainingAfterPartial.length + getPendingPublicInvoiceCountSync();

        if (remainingIds.length > 0) {
          await idbStorage.markSyncQueueFailed(remainingIds, errMsg);
          const refreshedQueue = await idbStorage.getPendingSyncQueue();
          this.pendingQueueCount = refreshedQueue.length + getPendingPublicInvoiceCountSync();
        }

        if (classified.immediateTrip) {
          this.tripCircuitBreaker({
            reason: classified.reason,
            errorCode: classified.code,
            errorMessage: errMsg,
            requiresManualReset: true,
          });
        } else {
          this.scheduleRetryWithBackoff();
        }
        return { success: false, error: errMsg };
      } finally {
        this.isSyncing = false;
        this.currentSyncIsManual = false;
        this.activeSyncPromise = null;
        if (
          this.hasPendingSyncRequest &&
          !this.isCircuitBreakerOpen() &&
          this.consecutiveFailureCount === 0
        ) {
          this.hasPendingSyncRequest = false;
          this.hasPendingChanges = true;
          const nextForce = this.pendingForcePull;
          this.pendingForcePull = false;
          setTimeout(() => this.triggerSync(150, { forcePull: nextForce }), 1500);
        } else {
          this.hasPendingSyncRequest = false;
          this.pendingForcePull = false;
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
    if (this.isCircuitBreakerOpen()) {
      return { success: false, error: 'Blocked because Sync Circuit Breaker is active.' };
    }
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

      // Delete all Firestore /users and /custom_roles belonging to this deleted shop
      // so the shop's Admin and Staff accounts immediately lose cloud authorization across all devices
      try {
        const shopUsersQ = query(
          collection(db, 'users'),
          where('shopId', '==', shopId),
          limit(200)
        );
        const shopUsersSnap = await getDocs(shopUsersQ);
        this.sessionCloudReads += Math.max(1, shopUsersSnap.size);
        for (const uDoc of shopUsersSnap.docs) {
          const uData = uDoc.data();
          const uEmail = String(uData?.email || '').trim().toLowerCase();
          if (uEmail === 'gdrasel04@gmail.com' || uData?.role === 'super_admin') continue;
          try {
            await deleteDoc(doc(db, 'users', uDoc.id));
            this.sessionCloudWrites += 1;
          } catch {}
        }
      } catch (uDelErr) {
        console.warn('Note deleting cloud users for deleted shop:', uDelErr);
      }

      try {
        const shopRolesQ = query(
          collection(db, 'custom_roles'),
          where('shopId', '==', shopId),
          limit(200)
        );
        const shopRolesSnap = await getDocs(shopRolesQ);
        this.sessionCloudReads += Math.max(1, shopRolesSnap.size);
        for (const rDoc of shopRolesSnap.docs) {
          try {
            await deleteDoc(doc(db, 'custom_roles', rDoc.id));
            this.sessionCloudWrites += 1;
          } catch {}
        }
      } catch (rDelErr) {
        console.warn('Note deleting cloud custom roles for deleted shop:', rDelErr);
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
      const classified = this.classifySyncFailure(err);
      if (classified.immediateTrip) {
        this.tripCircuitBreaker({
          reason: classified.reason,
          errorCode: classified.code,
          errorMessage: classified.message,
          requiresManualReset: true,
        });
      }
      const errMsg = err?.message || 'Failed to delete shop from cloud database.';
      console.warn('deleteShopFromCloud error:', errMsg);
      return { success: false, error: errMsg };
    }
  }

  /**
   * Authoritatively pushes a newly created or updated shop to central Firestore using sharded v2 sync.
   */
  public async pushShopToCloud(shop: any): Promise<{ success: boolean; error?: string }> {
    if (this.isCircuitBreakerOpen()) {
      return { success: false, error: 'Blocked because Sync Circuit Breaker is active.' };
    }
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
      if (typeof shop.slotNumber === 'number' && shop.slotNumber >= 1 && shop.slotNumber <= 10) {
        shopPayload.slotNumber = Math.floor(shop.slotNumber);
      }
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

      if (storage.getAllShopsRaw().length > 1 || shop.id === 'all') {
        await this.pushShardedScope({
          targetShopId: 'all',
          revision,
          ownerId: currentUid,
          userEmail: currentUserEmail,
          nowIso,
        });
      }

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
      const classified = this.classifySyncFailure(err);
      if (classified.immediateTrip) {
        this.tripCircuitBreaker({
          reason: classified.reason,
          errorCode: classified.code,
          errorMessage: classified.message,
          requiresManualReset: true,
        });
      }
      const errMsg = err?.message || 'Failed to push new shop to cloud database.';
      console.warn('pushShopToCloud error:', errMsg);
      return { success: false, error: errMsg };
    }
  }

  public async fetchSubscriptionPlansFromCloud(): Promise<SubscriptionPlan[]> {
    if (this.isCircuitBreakerOpen()) {
      return storage.getSubscriptionPlans();
    }
    try {
      const snap = await getDocs(collection(db, 'subscription_plans'));
      this.sessionCloudReads += 1;
      try {
        if (typeof localStorage !== 'undefined') {
          localStorage.setItem(PLANS_LAST_FETCH_KEY, String(Date.now()));
        }
      } catch {}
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
      const classified = this.classifySyncFailure(err);
      if (classified.immediateTrip) {
        this.tripCircuitBreaker({
          reason: classified.reason,
          errorCode: classified.code,
          errorMessage: classified.message,
          requiresManualReset: true,
        });
      }
      console.warn('fetchSubscriptionPlansFromCloud note:', err);
      return storage.getSubscriptionPlans();
    }
  }

  public async pushSubscriptionPlanToCloud(
    plan: SubscriptionPlan
  ): Promise<{ success: boolean; error?: string }> {
    if (this.isCircuitBreakerOpen()) {
      return { success: false, error: 'Blocked because Sync Circuit Breaker is active.' };
    }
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
      return { success: true };
    } catch (err: any) {
      const classified = this.classifySyncFailure(err);
      if (classified.immediateTrip) {
        this.tripCircuitBreaker({
          reason: classified.reason,
          errorCode: classified.code,
          errorMessage: classified.message,
          requiresManualReset: true,
        });
      }
      const errMsg = err?.message || 'Failed to sync subscription plan.';
      console.warn('pushSubscriptionPlanToCloud error:', errMsg);
      return { success: false, error: errMsg };
    }
  }

  public async deleteSubscriptionPlanFromCloud(
    planId: string
  ): Promise<{ success: boolean; error?: string }> {
    if (this.isCircuitBreakerOpen()) {
      return { success: false, error: 'Blocked because Sync Circuit Breaker is active.' };
    }
    if (!planId) return { success: false, error: 'Missing plan ID.' };
    try {
      await deleteDoc(doc(db, 'subscription_plans', planId));
      this.sessionCloudWrites += 1;
      return { success: true };
    } catch (err: any) {
      const classified = this.classifySyncFailure(err);
      if (classified.immediateTrip) {
        this.tripCircuitBreaker({
          reason: classified.reason,
          errorCode: classified.code,
          errorMessage: classified.message,
          requiresManualReset: true,
        });
      }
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

  private async flushDeletedPublicInvoiceMarkers(
    activeShopId: string,
    isSuper: boolean
  ): Promise<number> {
    if (
      this.isCircuitBreakerOpen() ||
      !auth.currentUser ||
      (typeof navigator !== 'undefined' && !navigator.onLine)
    ) {
      return 0;
    }

    const DONE_KEY = 'quickline_pub_inv_deleted_done_v1';
    let doneIds: string[] = [];
    try {
      const raw = localStorage.getItem(DONE_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      if (Array.isArray(parsed)) doneIds = parsed.map((x) => String(x));
    } catch {
      doneIds = [];
    }
    const doneSet = new Set(doneIds);

    const activeSales = storage.getAllSalesRaw();
    const activeSaleIds = new Set(activeSales.map((s) => String(s.id || '')));
    const activePublicIds = new Set(
      activeSales.map((s) => String(s.publicQrId || '')).filter(Boolean)
    );

    const markers = storage
      .getDeletedMarkers()
      .filter((m) => {
        if (m.collection !== 'public_invoices' || !m.id) return false;
        if (!isSuper && m.shopId && m.shopId !== activeShopId) return false;
        if (doneSet.has(m.id)) return false;
        if (activePublicIds.has(m.id)) return false;
        if (m.secondaryKey && activeSaleIds.has(m.secondaryKey)) return false;
        return true;
      })
      .map((m) => m.id);

    if (markers.length === 0) return 0;

    const res = await deletePublicInvoicesFromCloud(markers);
    const updatedDone = Array.from(new Set([...doneIds, ...markers])).slice(-1500);
    try {
      localStorage.setItem(DONE_KEY, JSON.stringify(updatedDone));
    } catch {}
    return res.deletedCount;
  }

  /**
   * Synchronizes with Firebase first, then permanently deletes orphaned `public_invoices`
   * documents and stale legacy `store_sync` (`snapshot_*` or unreferenced `shard_*`) documents
   * while preserving all current active sales, shops, and manifests.
   */
  public async cleanupStaleCloudData(): Promise<{
    success: boolean;
    deletedPublicInvoices: number;
    deletedStaleSyncDocs: number;
    remainingWarning?: string;
    message: string;
    error?: string;
  }> {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return {
        success: false,
        deletedPublicInvoices: 0,
        deletedStaleSyncDocs: 0,
        message: 'Device is offline. Connect to the internet to clean old Firestore records.',
        error: 'Device is offline.',
      };
    }

    if (!auth.currentUser) {
      return {
        success: false,
        deletedPublicInvoices: 0,
        deletedStaleSyncDocs: 0,
        message: 'Please sign in to Firebase first before cleaning cloud records.',
        error: 'Not authenticated.',
      };
    }

    if (this.isCircuitBreakerOpen()) {
      return {
        success: false,
        deletedPublicInvoices: 0,
        deletedStaleSyncDocs: 0,
        message: 'Sync Circuit Breaker is open. Reset Circuit Breaker first before cleaning cloud data.',
        error: 'Sync Circuit Breaker is open.',
      };
    }

    // 1. Pull latest cloud state first so active sales & manifests across devices are never treated as orphans
    const syncRes = await this.syncWithFirebase({ forcePull: true, manualUserTrigger: true });
    if (!syncRes.success) {
      return {
        success: false,
        deletedPublicInvoices: 0,
        deletedStaleSyncDocs: 0,
        message: `Cloud sync failed before cleanup: ${syncRes.error || 'Unable to verify active records.'}`,
        error: syncRes.error || 'Sync failed before cleanup.',
      };
    }

    const isSuper = storage.isSuperAdmin();
    const activeShopId = storage.getActiveShopId() || 'branch_1';
    const activeSales = storage.getAllSalesRaw();

    let deletedPublicInvoices = 0;
    let deletedStaleSyncDocs = 0;
    let remainingWarning: string | undefined;

    // 2. Clean queued & deleted_marker public_invoices first
    try {
      await flushPendingPublicInvoices({ activeSales });
      deletedPublicInvoices += await this.flushDeletedPublicInvoiceMarkers(activeShopId, isSuper);
    } catch {
      // ignore non-fatal queue error
    }

    // 3. Super Admin scans paginated /public_invoices & deletes any document whose sale no longer exists
    if (isSuper) {
      const orphanRes = await cleanupOrphanedPublicInvoicesInCloud(activeSales, {
        isSuperAdmin: true,
        maxPages: 8,
        pageSize: 200,
      });
      deletedPublicInvoices += orphanRes.deleted;
      if (orphanRes.hasMore) {
        remainingWarning = 'More older public invoices remain; click Clean Old Cloud Invoices again to continue.';
      } else if (orphanRes.error) {
        remainingWarning = orphanRes.error;
      } else {
        try {
          localStorage.setItem('quickline_pub_inv_orphan_sweep_v1', String(Date.now()));
        } catch {}
      }
    } else {
      remainingWarning = 'Sign in with Super Admin account to scan all legacy public_invoices across Firebase.';
    }

    // 4. Clean stale legacy store_sync docs (snapshot_* v1 docs & unreferenced shard_* chunks)
    try {
      const registeredShops = storage.getAllShopsRaw();
      const activeManifestIds = new Set<string>([
        getManifestDocId(activeShopId),
        ...registeredShops.map((b) => getManifestDocId(b.id)),
      ]);
      if (isSuper) {
        activeManifestIds.add(getManifestDocId('all'));
      }

      const activeShardIds = new Set<string>();
      for (const shardSet of this.remoteManifestShardIdsByScope.values()) {
        for (const sId of shardSet) {
          if (sId) activeShardIds.add(sId);
        }
      }

      const scannedDocs: Array<{ id: string }> = [];
      let cursorDoc: DocumentSnapshot | null = null;
      const PAGE_SIZE = 100;
      const MAX_PAGES = 5;

      for (let page = 0; page < MAX_PAGES; page++) {
        if (this.isCircuitBreakerOpen()) break;
        const syncQuery = isSuper
          ? cursorDoc
            ? query(collection(db, 'store_sync'), startAfter(cursorDoc), limit(PAGE_SIZE))
            : query(collection(db, 'store_sync'), limit(PAGE_SIZE))
          : cursorDoc
          ? query(
              collection(db, 'store_sync'),
              where('shopId', '==', activeShopId),
              startAfter(cursorDoc),
              limit(PAGE_SIZE)
            )
          : query(
              collection(db, 'store_sync'),
              where('shopId', '==', activeShopId),
              limit(PAGE_SIZE)
            );

        const snap = await this.withTimeout(
          getDocs(syncQuery),
          15000,
          `Scan store_sync (page ${page + 1})`
        );
        this.sessionCloudReads += 1;
        if (snap.empty) break;

        cursorDoc = snap.docs[snap.docs.length - 1];
        for (const d of snap.docs) {
          scannedDocs.push({ id: d.id });
          if (d.id.startsWith('manifest_') && activeManifestIds.has(d.id)) {
            const p = d.data()?.payload;
            if (Array.isArray(p?.shardIds)) {
              for (const sId of p.shardIds) {
                if (typeof sId === 'string' && sId) activeShardIds.add(sId);
              }
            }
            if (Array.isArray(p?.shardsMeta)) {
              for (const entry of p.shardsMeta) {
                if (entry?.docId) activeShardIds.add(String(entry.docId));
              }
            }
          }
        }
        if (snap.docs.length < PAGE_SIZE) break;
      }

      // Double-check every active manifest's shard list if not already seen in scan
      for (const mId of activeManifestIds) {
        if (this.isCircuitBreakerOpen()) break;
        const scope = mId.replace(/^manifest_/, '');
        if (this.manifestExistsByScope.get(scope) === false) continue;
        if (!scannedDocs.some((x) => x.id === mId)) {
          try {
            const mSnap = await getDoc(doc(db, 'store_sync', mId));
            this.sessionCloudReads += 1;
            if (mSnap.exists()) {
              const p = mSnap.data()?.payload;
              if (Array.isArray(p?.shardIds)) {
                for (const sId of p.shardIds) {
                  if (typeof sId === 'string' && sId) activeShardIds.add(sId);
                }
              }
            }
          } catch {}
        }
      }

      const staleSyncIds = scannedDocs
        .map((x) => x.id)
        .filter((id) => {
          if (id.startsWith('snapshot_')) return true;
          if (id.startsWith('shard_') && !activeShardIds.has(id)) return true;
          if (isSuper && id.startsWith('manifest_') && !activeManifestIds.has(id)) return true;
          return false;
        });

      const DELETE_BATCH = 5;
      for (let i = 0; i < staleSyncIds.length; i += DELETE_BATCH) {
        if (this.isCircuitBreakerOpen()) break;
        const batch = staleSyncIds.slice(i, i + DELETE_BATCH);
        await Promise.all(
          batch.map(async (id) => {
            try {
              await this.withTimeout(
                deleteDoc(doc(db, 'store_sync', id)),
                10000,
                `Delete stale sync doc (${id})`
              );
              this.sessionCloudWrites += 1;
              this.inMemoryShardCache.delete(id);
              deletedStaleSyncDocs += 1;
            } catch {}
          })
        );
      }
    } catch (syncCleanErr: any) {
      const classified = this.classifySyncFailure(syncCleanErr);
      if (classified.immediateTrip) {
        this.tripCircuitBreaker({
          reason: classified.reason,
          errorCode: classified.code,
          errorMessage: classified.message,
          requiresManualReset: true,
        });
      }
      if (!remainingWarning) {
        remainingWarning = classified.message;
      }
    }

    const remainingQueue = await idbStorage.getPendingSyncQueue();
    this.pendingQueueCount = remainingQueue.length + getPendingPublicInvoiceCountSync();
    this.notify();

    return {
      success: true,
      deletedPublicInvoices,
      deletedStaleSyncDocs,
      remainingWarning,
      message: `Cloud cleanup finished: removed ${deletedPublicInvoices} old public invoice(s) and ${deletedStaleSyncDocs} stale sync chunk(s). Active sales (${activeSales.length}) preserved.`,
    };
  }

  /**
   * Purges historical Sales Invoices between [fromDate, toDate] WITHOUT touching Inventory Stock,
   * then syncs updated state + deleted_markers and deletes matching Firestore `public_invoices`.
   */
  public async purgeHistoricalInvoicesAndSync(params: {
    fromDate: string;
    toDate: string;
    includeDueInvoices?: boolean;
  }): Promise<{
    success: boolean;
    deletedSalesCount: number;
    skippedDueCount: number;
    deletedCloudPublicInvoices: number;
    syncedToCloud: boolean;
    message: string;
    error?: string;
  }> {
    const localRes = storage.purgeInvoicesByDateRange({
      fromDate: params.fromDate,
      toDate: params.toDate,
      includeDueInvoices: params.includeDueInvoices,
    });
    if (!localRes.success) {
      return {
        success: false,
        deletedSalesCount: 0,
        skippedDueCount: 0,
        deletedCloudPublicInvoices: 0,
        syncedToCloud: false,
        message: localRes.message,
        error: localRes.error,
      };
    }

    let deletedCloudPublicInvoices = 0;
    let syncedToCloud = false;
    let cloudNote = '';

    const canSyncNow =
      typeof navigator === 'undefined' ||
      (navigator.onLine && Boolean(auth.currentUser) && !this.isCircuitBreakerOpen());

    if (canSyncNow && auth.currentUser) {
      if (localRes.deletedPublicIds.length > 0) {
        const delRes = await deletePublicInvoicesFromCloud(localRes.deletedPublicIds);
        deletedCloudPublicInvoices += delRes.deletedCount;
      }

      if (storage.isSuperAdmin()) {
        const rangeCloudRes = await cleanupPublicInvoicesInCloudByDateRange({
          fromDate: params.fromDate,
          toDate: params.toDate,
          activeSales: storage.getAllSalesRaw(),
          isSuperAdmin: true,
          maxPages: 8,
          pageSize: 200,
        });
        deletedCloudPublicInvoices += rangeCloudRes.deleted;
        if (rangeCloudRes.hasMore) {
          cloudNote = ' Additional older QR public invoices remain; run cleanup again if needed.';
        }
      }

      if (localRes.deletedSalesCount > 0) {
        const syncRes = await this.syncWithFirebase({ forcePull: false, manualUserTrigger: true });
        syncedToCloud = syncRes.success;
        if (!syncRes.success && syncRes.error) {
          cloudNote += ` Local purge complete; cloud sync deferred (${syncRes.error}).`;
        }
      } else {
        syncedToCloud = true;
      }
    } else if (localRes.deletedSalesCount > 0 || localRes.deletedPublicIds.length > 0) {
      cloudNote = ' Offline/paused: queued for automatic deletion on next Firebase sync.';
    }

    const remainingQueue = await idbStorage.getPendingSyncQueue();
    this.pendingQueueCount = remainingQueue.length + getPendingPublicInvoiceCountSync();
    this.notify();

    return {
      success: true,
      deletedSalesCount: localRes.deletedSalesCount,
      skippedDueCount: localRes.skippedDueCount,
      deletedCloudPublicInvoices,
      syncedToCloud,
      message: `Deleted ${localRes.deletedSalesCount} sales invoice(s) & ${deletedCloudPublicInvoices} cloud QR invoice(s) (${params.fromDate} to ${params.toDate}). Inventory stock untouched.${
        localRes.skippedDueCount > 0 ? ` ${localRes.skippedDueCount} unpaid due invoice(s) protected.` : ''
      }${cloudNote}`,
    };
  }

  /**
   * Purges historical Inventory Stock records inside [fromDate, toDate] WITHOUT touching
   * any Sales Invoices, then immediately pushes updated shards + deleted_markers to Firebase.
   */
  public async purgeHistoricalInventoryStockAndSync(params: {
    fromDate: string;
    toDate: string;
    targets: {
      stockMovements?: boolean;
      soldImeiHistory?: boolean;
      zeroStockProducts?: boolean;
    };
  }): Promise<{
    success: boolean;
    deletedMovements: number;
    deletedSoldImeis: number;
    deletedZeroProducts: number;
    totalDeleted: number;
    syncedToCloud: boolean;
    message: string;
    error?: string;
  }> {
    const localRes = storage.purgeInventoryStockByDateRange(params);
    if (!localRes.success) {
      return {
        ...localRes,
        syncedToCloud: false,
      };
    }

    let syncedToCloud = false;
    let cloudNote = '';
    const canSyncNow =
      typeof navigator === 'undefined' ||
      (navigator.onLine && Boolean(auth.currentUser) && !this.isCircuitBreakerOpen());

    if (localRes.totalDeleted > 0) {
      if (canSyncNow && auth.currentUser) {
        const syncRes = await this.syncWithFirebase({ forcePull: false, manualUserTrigger: true });
        syncedToCloud = syncRes.success;
        if (!syncRes.success && syncRes.error) {
          cloudNote = ` Local cleanup done; cloud sync queued (${syncRes.error}).`;
        }
      } else {
        cloudNote = ' Offline/paused: queued for next Firebase sync.';
      }
    } else {
      syncedToCloud = true;
    }

    const remainingQueue = await idbStorage.getPendingSyncQueue();
    this.pendingQueueCount = remainingQueue.length + getPendingPublicInvoiceCountSync();
    this.notify();

    return {
      ...localRes,
      syncedToCloud,
      message: `${localRes.message}${cloudNote}`,
    };
  }
}

export const syncService = new SyncService();
