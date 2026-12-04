import { initializeApp, getApps, getApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import {
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  memoryLocalCache,
  doc,
  getDocFromServer,
  Firestore,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

export const FIRESTORE_USE_MEMORY_CACHE_KEY = 'quickline_firestore_use_memory_cache_v1';
export const FIRESTORE_PURGE_IDB_KEY = 'quickline_firestore_purge_idb_v1';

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
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(FIRESTORE_USE_MEMORY_CACHE_KEY, '1');
    localStorage.setItem(FIRESTORE_PURGE_IDB_KEY, '1');
  } catch {
    // ignore quota errors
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
if (typeof localStorage !== 'undefined') {
  try {
    shouldUseMemoryCache = localStorage.getItem(FIRESTORE_USE_MEMORY_CACHE_KEY) === '1';
    shouldPurgeBrokenIdb = localStorage.getItem(FIRESTORE_PURGE_IDB_KEY) === '1';
  } catch {
    // ignore
  }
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

// Initialize Firebase Authentication
export const auth = getAuth(firebaseApp);

if (typeof window !== 'undefined') {
  window.addEventListener('unhandledrejection', (event) => {
    if (isFirestoreCacheCorruptionError(event?.reason)) {
      markFirestoreCacheForRecovery();
    }
  });
  window.addEventListener('error', (event) => {
    if (isFirestoreCacheCorruptionError(event?.error || event?.message)) {
      markFirestoreCacheForRecovery();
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

async function testConnection() {
  try {
    const probePromise = getDocFromServer(doc(db, 'test', 'connection'));
    const timeoutPromise = new Promise((_, reject) =>
      setTimeout(() => reject(new Error('connection probe timeout')), 4000)
    );
    await Promise.race([probePromise, timeoutPromise]);
  } catch (error) {
    if (isFirestoreCacheCorruptionError(error)) {
      markFirestoreCacheForRecovery();
    }
    if (error instanceof Error && (error.message.includes('the client is offline') || error.message.includes('timeout'))) {
      console.warn(
        `Cloud Firestore initializing connection for project ${firebaseConfig.projectId}.`
      );
    }
  }
}

if (typeof window !== 'undefined' && (typeof navigator === 'undefined' || navigator.onLine)) {
  testConnection();
}
