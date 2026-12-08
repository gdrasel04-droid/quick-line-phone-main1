import { initializeApp, getApps, getApp } from 'firebase/app';
import { getAuth, initializeAuth, inMemoryPersistence, type Auth } from 'firebase/auth';
import {
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  memoryLocalCache,
  doc,
  getDocFromServer,
  disableNetwork,
  enableNetwork,
  Firestore,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

export const FIRESTORE_USE_MEMORY_CACHE_KEY = 'quickline_firestore_use_memory_cache_v1';
export const FIRESTORE_PURGE_IDB_KEY = 'quickline_firestore_purge_idb_v1';
const SHARED_CIRCUIT_BREAKER_KEY = 'quickline_sync_circuit_breaker_v1';

export function isQuotaCircuitBreakerStored(): boolean {
  try {
    if (typeof localStorage === 'undefined') return false;
    const raw = localStorage.getItem(SHARED_CIRCUIT_BREAKER_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw);
    if (!parsed?.open || parsed?.reason !== 'quota_exceeded') return false;
    const cooldownUntil = Number(parsed.cooldownUntilMs || 0);
    return parsed.requiresManualReset !== false || cooldownUntil > Date.now();
  } catch {
    return false;
  }
}

/**
 * Safely deletes broken Firestore IndexedDB persistence databases (`firestore/...`)
 * while strictly preserving Firebase Authentication's `firebaseLocalStorageDb`.
 */
export async function purgeBrokenFirestoreIndexedDBs(): Promise<number> {
  if (typeof indexedDB === 'undefined' || typeof (indexedDB as any).databases !== 'function') {
    return 0;
  }
  let deletedCount = 0;
  try {
    const dbs: Array<{ name?: string }> = await Promise.race([
      (indexedDB as any).databases(),
      new Promise<any[]>((resolve) => setTimeout(() => resolve([]), 3000)),
    ]);
    if (!Array.isArray(dbs)) return 0;
    for (const dbInfo of dbs) {
      const dbName = String(dbInfo?.name || '').trim();
      const lower = dbName.toLowerCase();
      // NEVER touch Firebase Auth's firebaseLocalStorageDb
      if (!dbName || lower.startsWith('firebase') || !lower.startsWith('firestore')) {
        continue;
      }
      const deleted = await new Promise<boolean>((resolve) => {
        let done = false;
        const finish = (ok: boolean) => {
          if (!done) {
            done = true;
            resolve(ok);
          }
        };
        const timer = setTimeout(() => finish(false), 2000);
        try {
          const req = indexedDB.deleteDatabase(dbName);
          req.onsuccess = () => {
            clearTimeout(timer);
            finish(true);
          };
          req.onerror = () => {
            clearTimeout(timer);
            finish(false);
          };
          req.onblocked = () => {
            clearTimeout(timer);
            finish(false);
          };
        } catch {
          clearTimeout(timer);
          finish(false);
        }
      });
      if (deleted) deletedCount += 1;
    }
  } catch {
    // ignore unsupported environments
  }
  return deletedCount;
}

export function markFirestoreCacheForRecovery(): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(FIRESTORE_USE_MEMORY_CACHE_KEY, '1');
    localStorage.setItem(FIRESTORE_PURGE_IDB_KEY, '1');
  } catch {
    // ignore quota or SecurityError in restricted iframes
  }
}

function isFirestoreCacheCorruptionError(err: unknown): boolean {
  const msg = String(
    err instanceof Error ? `${err.name} ${err.message}` : (err as any)?.message || err || ''
  ).toLowerCase();
  return (
    msg.includes('internal assertion failed') ||
    (msg.includes('quotaexceeded') && msg.includes('firestore')) ||
    (msg.includes('quota') && msg.includes('indexeddb')) ||
    msg.includes('unexpected state')
  );
}

// Initialize Firebase using the project's provisioned configuration
export const firebaseApp = getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();

const firestoreDbId = firebaseConfig.firestoreDatabaseId || undefined;

let shouldUseMemoryCache = false;
let shouldPurgeBrokenIdb = false;
let storageRestricted = false;
try {
  if (typeof localStorage !== 'undefined') {
    localStorage.getItem('__qb_storage_probe__');
    shouldUseMemoryCache = localStorage.getItem(FIRESTORE_USE_MEMORY_CACHE_KEY) === '1';
    shouldPurgeBrokenIdb = localStorage.getItem(FIRESTORE_PURGE_IDB_KEY) === '1';
  }
  if (typeof sessionStorage !== 'undefined') {
    sessionStorage.getItem('__qb_storage_probe__');
  }
} catch {
  // Cross-origin iframe blocked localStorage/sessionStorage — force in-memory Firestore & Auth
  storageRestricted = true;
  shouldUseMemoryCache = true;
}

// If recovery purge was scheduled, boot with memoryLocalCache() so no open lock blocks IDB deletion,
// purge broken firestore/* IDBs cleanly, and clear the recovery flags once clean.
if (shouldPurgeBrokenIdb && typeof window !== 'undefined') {
  shouldUseMemoryCache = true;
  void purgeBrokenFirestoreIndexedDBs().finally(() => {
    try {
      localStorage.removeItem(FIRESTORE_PURGE_IDB_KEY);
      localStorage.removeItem(FIRESTORE_USE_MEMORY_CACHE_KEY);
    } catch {
      // ignore
    }
  });
}

let firestoreInstance: Firestore;
try {
  firestoreInstance = initializeFirestore(
    firebaseApp,
    shouldUseMemoryCache
      ? {
          localCache: memoryLocalCache(),
          experimentalAutoDetectLongPolling: true,
        }
      : {
          localCache: persistentLocalCache({
            tabManager: persistentMultipleTabManager(),
          }),
          experimentalAutoDetectLongPolling: true,
        },
    firestoreDbId
  );
} catch {
  try {
    firestoreInstance = initializeFirestore(
      firebaseApp,
      {
        localCache: memoryLocalCache(),
        experimentalAutoDetectLongPolling: true,
      },
      firestoreDbId
    );
  } catch {
    firestoreInstance = getFirestore(firebaseApp, firestoreDbId);
  }
}
export const db: Firestore = firestoreInstance;

export const FIRESTORE_UPGRADE_URL = `https://console.firebase.google.com/project/${encodeURIComponent(
  firebaseConfig.projectId
)}/firestore/databases/${encodeURIComponent(
  firebaseConfig.firestoreDatabaseId || '(default)'
)}/data?openUpgradeDialog=true`;
export const FIRESTORE_PRICING_URL = 'https://firebase.google.com/pricing#cloud-firestore';

let firestoreNetworkPausedForQuota = false;
let lastQuotaObservedAtMs = 0;
let lastQuotaObservedMessage = '';
const quotaObservedListeners = new Set<() => void>();

export function isQuotaExceededError(err: unknown): boolean {
  const code = String((err as any)?.code || '').toLowerCase();
  const msg = String(
    err instanceof Error ? `${err.name} ${err.message}` : (err as any)?.message || err || ''
  ).toLowerCase();
  return (
    code.includes('resource-exhausted') ||
    msg.includes('resource-exhausted') ||
    msg.includes('quota limit exceeded') ||
    msg.includes('free daily write units') ||
    msg.includes('free daily read units') ||
    msg.includes('too many requests')
  );
}

export function wasQuotaErrorObservedRecently(windowMs: number = 120_000): boolean {
  return (
    isQuotaCircuitBreakerStored() ||
    (lastQuotaObservedAtMs > 0 && Date.now() - lastQuotaObservedAtMs <= windowMs)
  );
}

export function getLastQuotaObservedMessage(): string {
  return lastQuotaObservedMessage;
}

export function onQuotaErrorObserved(listener: () => void): () => void {
  quotaObservedListeners.add(listener);
  return () => {
    quotaObservedListeners.delete(listener);
  };
}

function persistQuotaCircuitBreaker(message?: string): void {
  try {
    if (typeof localStorage === 'undefined') return;
    const raw = localStorage.getItem(SHARED_CIRCUIT_BREAKER_KEY);
    if (raw) {
      const existing = JSON.parse(raw);
      if (existing?.open && existing?.reason === 'quota_exceeded') {
        return;
      }
    }
    const now = Date.now();
    const payload = {
      open: true,
      reason: 'quota_exceeded',
      errorCode: 'resource-exhausted',
      errorMessage: String(
        message ||
          lastQuotaObservedMessage ||
          'Firestore daily free-tier quota exceeded. Sync paused until daily quota resets (midnight Pacific Time).'
      ).slice(0, 400),
      openedAtMs: now,
      cooldownUntilMs: now + 86_400_000,
      failureCount: 1,
      requiresManualReset: true,
    };
    localStorage.setItem(SHARED_CIRCUIT_BREAKER_KEY, JSON.stringify(payload));
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        const ch = new BroadcastChannel('quickline_sync_coordination_v1');
        ch.postMessage({ type: 'CIRCUIT_BREAKER_OPENED', reason: 'quota_exceeded' });
        ch.close();
      } catch {
        // ignore
      }
    }
  } catch {
    // ignore storage errors
  }
}

export function markQuotaErrorObserved(message?: string): void {
  lastQuotaObservedAtMs = Date.now();
  if (message) {
    lastQuotaObservedMessage = String(message).slice(0, 400);
  }
  persistQuotaCircuitBreaker(lastQuotaObservedMessage);
  pauseFirestoreNetworkForQuota();
  quotaObservedListeners.forEach((cb) => {
    try {
      cb();
    } catch {
      // ignore listener error
    }
  });
}

export function pauseFirestoreNetworkForQuota(): void {
  if (firestoreNetworkPausedForQuota) return;
  firestoreNetworkPausedForQuota = true;
  try {
    void disableNetwork(db).catch(() => {});
  } catch {
    // ignore in non-browser/test environments
  }
}

export async function resumeFirestoreNetwork(): Promise<void> {
  firestoreNetworkPausedForQuota = false;
  lastQuotaObservedAtMs = 0;
  try {
    await enableNetwork(db);
  } catch {
    // ignore
  }
}

// Initialize Firebase Authentication with graceful fallback if browser storage is blocked
let authInstance: Auth;
if (storageRestricted) {
  try {
    authInstance = initializeAuth(firebaseApp, { persistence: inMemoryPersistence });
  } catch {
    authInstance = getAuth(firebaseApp);
  }
} else {
  try {
    authInstance = getAuth(firebaseApp);
  } catch {
    try {
      authInstance = initializeAuth(firebaseApp, { persistence: inMemoryPersistence });
    } catch {
      authInstance = getAuth(firebaseApp);
    }
  }
}
export const auth: Auth = authInstance;

if (typeof window !== 'undefined') {
  const g = globalThis as any;
  if (!g.__quicklineQuotaConsoleHooked && typeof console !== 'undefined') {
    g.__quicklineQuotaConsoleHooked = true;
    const origError = console.error.bind(console);
    const origWarn = console.warn.bind(console);
    let insideHook = false;

    const inspectConsoleArgs = (args: any[]) => {
      if (insideHook) return;
      try {
        insideHook = true;
        const text = args
          .map((a) => (typeof a === 'string' ? a : a instanceof Error ? `${a.name} ${a.message}` : ''))
          .join(' ');
        if (
          text &&
          (text.includes('@firebase/firestore') || text.toLowerCase().includes('firestore')) &&
          isQuotaExceededError(text)
        ) {
          markQuotaErrorObserved(text);
        }
      } catch {
        // ignore inspection failures
      } finally {
        insideHook = false;
      }
    };

    console.error = (...args: any[]) => {
      origError(...args);
      inspectConsoleArgs(args);
    };
    console.warn = (...args: any[]) => {
      origWarn(...args);
      inspectConsoleArgs(args);
    };
  }

  window.addEventListener('unhandledrejection', (event) => {
    if (isFirestoreCacheCorruptionError(event?.reason)) {
      markFirestoreCacheForRecovery();
    }
    if (isQuotaExceededError(event?.reason)) {
      markQuotaErrorObserved(
        event?.reason instanceof Error ? event.reason.message : String(event?.reason || '')
      );
    }
  });
  window.addEventListener('error', (event) => {
    if (isFirestoreCacheCorruptionError(event?.error || event?.message)) {
      markFirestoreCacheForRecovery();
    }
    if (isQuotaExceededError(event?.error || event?.message)) {
      markQuotaErrorObserved(String(event?.message || ''));
    }
  });
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  if (isFirestoreCacheCorruptionError(error)) {
    markFirestoreCacheForRecovery();
  }
  if (isQuotaExceededError(error)) {
    pauseFirestoreNetworkForQuota();
  }
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

const CONN_PROBE_STORAGE_KEY = 'quickline_conn_ok_ts_v1';
const CONN_PROBE_TTL_MS = 24 * 60 * 60 * 1000;

async function testConnection() {
  if (isQuotaCircuitBreakerStored()) {
    pauseFirestoreNetworkForQuota();
    return;
  }
  try {
    if (typeof localStorage !== 'undefined') {
      const okTs = Number(localStorage.getItem(CONN_PROBE_STORAGE_KEY) || 0);
      if (okTs > 0 && Date.now() - okTs < CONN_PROBE_TTL_MS) {
        return;
      }
    }
  } catch {
    // Ignore localStorage restrictions
  }
  try {
    const probePromise = getDocFromServer(doc(db, 'test', 'connection'));
    const timeoutPromise = new Promise((_, reject) =>
      setTimeout(() => reject(new Error('connection probe timeout')), 4000)
    );
    await Promise.race([probePromise, timeoutPromise]);
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(CONN_PROBE_STORAGE_KEY, String(Date.now()));
      }
    } catch {
      // Ignore localStorage restrictions
    }
  } catch (error) {
    if (isFirestoreCacheCorruptionError(error)) {
      markFirestoreCacheForRecovery();
    }
    if (isQuotaExceededError(error)) {
      pauseFirestoreNetworkForQuota();
      return;
    }
    if (error instanceof Error && (error.message.includes('the client is offline') || error.message.includes('timeout'))) {
      console.warn(
        `Cloud Firestore initializing connection for project ${firebaseConfig.projectId}.`
      );
    }
  }
}

if (typeof window !== 'undefined') {
  if (isQuotaCircuitBreakerStored()) {
    pauseFirestoreNetworkForQuota();
  } else if (typeof navigator === 'undefined' || navigator.onLine) {
    testConnection();
  }
}
