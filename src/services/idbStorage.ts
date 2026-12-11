import type { AuditLogEntry, PublicInvoiceReceipt } from '../types';
import type { DeletionMarker } from './storage';

export const IDB_DATABASE_NAME = 'quick_bill_offline_db';
export const IDB_DATABASE_VERSION = 1;

export const IDB_STORES = {
  APP_STATE: 'app_state',
  SHOP_PARTITIONS: 'shop_partitions',
  SYNC_QUEUE: 'sync_queue',
  SYNC_META: 'sync_meta',
} as const;

export interface PendingSyncQueueItem {
  id: string;
  shopId: string;
  actionType: 'shop_mutation' | 'settings_update' | 'deletion' | 'full_sync';
  summary: string;
  revision: number;
  queuedAt: string;
  updatedAt: string;
  attempts: number;
  lastError?: string | null;
  status: 'pending' | 'retrying';
}

export interface ShopSyncWatermarkShardMeta {
  docId: string;
  group: string;
  part: number;
  checksum: string;
  estimatedBytes: number;
  collectionNames?: string[];
}

export interface ShopSyncWatermark {
  key: string;
  shopId: string;
  lastCloudUpdatedAt?: string | null;
  lastLocalRevision: number;
  lastSyncedRevision: number;
  lastSyncSuccessAt?: string | null;
  ownerId?: string | null;
  schemaVersion?: number;
  manifestRevision?: number;
  activeShardsCount?: number;
  largestShardBytes?: number;
  lastManifestPublishedAt?: string | null;
  migratedLegacySnapshot?: boolean;
  shardsMeta?: ShopSyncWatermarkShardMeta[];
}

export interface IDBDiagnostics {
  isAvailable: boolean;
  isInitialized: boolean;
  driverName: string;
  dbName: string;
  dbVersion: number;
  partitionCount: number;
  partitionShopIds: string[];
  pendingQueueCount: number;
  lastPersistedAt: string | null;
  error: string | null;
}

type DiagnosticsListener = (diag: IDBDiagnostics) => void;

class IndexedDBStorageManager {
  private db: IDBDatabase | null = null;
  private openPromise: Promise<IDBDatabase | null> | null = null;
  private isAvailable: boolean = false;
  private isInitialized: boolean = false;
  private lastError: string | null = null;
  private lastPersistedAt: string | null = null;
  private cachedPartitionIds: string[] = [];
  private cachedPendingCount: number = 0;
  private listeners: Set<DiagnosticsListener> = new Set();

  public isSupported(): boolean {
    return typeof indexedDB !== 'undefined' && indexedDB !== null;
  }

  public subscribe(listener: DiagnosticsListener): () => void {
    this.listeners.add(listener);
    listener(this.getDiagnostics());
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify() {
    const diag = this.getDiagnostics();
    this.listeners.forEach((fn) => {
      try {
        fn(diag);
      } catch {
        // ignore listener error
      }
    });
  }

  public getDiagnostics(): IDBDiagnostics {
    const supported = this.isSupported();
    const active = supported && this.isAvailable && this.db !== null;
    return {
      isAvailable: active,
      isInitialized: this.isInitialized,
      driverName: active
        ? `IndexedDB (${IDB_DATABASE_NAME}) + localStorage mirror`
        : 'localStorage fallback (IndexedDB unavailable)',
      dbName: IDB_DATABASE_NAME,
      dbVersion: IDB_DATABASE_VERSION,
      partitionCount: this.cachedPartitionIds.length,
      partitionShopIds: [...this.cachedPartitionIds],
      pendingQueueCount: this.cachedPendingCount,
      lastPersistedAt: this.lastPersistedAt,
      error: this.lastError,
    };
  }

  public async openDatabase(): Promise<IDBDatabase | null> {
    if (!this.isSupported()) {
      this.isAvailable = false;
      this.isInitialized = true;
      this.lastError = 'IndexedDB API not supported in this environment.';
      this.notify();
      return null;
    }

    if (this.db) {
      return this.db;
    }

    if (this.openPromise) {
      return this.openPromise;
    }

    this.openPromise = new Promise<IDBDatabase | null>((resolve) => {
      try {
        const req = indexedDB.open(IDB_DATABASE_NAME, IDB_DATABASE_VERSION);

        req.onupgradeneeded = () => {
          const database = req.result;
          if (!database.objectStoreNames.contains(IDB_STORES.APP_STATE)) {
            database.createObjectStore(IDB_STORES.APP_STATE, { keyPath: 'key' });
          }
          if (!database.objectStoreNames.contains(IDB_STORES.SHOP_PARTITIONS)) {
            database.createObjectStore(IDB_STORES.SHOP_PARTITIONS, { keyPath: 'shopId' });
          }
          if (!database.objectStoreNames.contains(IDB_STORES.SYNC_QUEUE)) {
            const qStore = database.createObjectStore(IDB_STORES.SYNC_QUEUE, { keyPath: 'id' });
            qStore.createIndex('by_shop', 'shopId', { unique: false });
            qStore.createIndex('by_status', 'status', { unique: false });
          }
          if (!database.objectStoreNames.contains(IDB_STORES.SYNC_META)) {
            database.createObjectStore(IDB_STORES.SYNC_META, { keyPath: 'key' });
          }
        };

        req.onsuccess = () => {
          const database = req.result;
          database.onversionchange = () => {
            try {
              database.close();
            } catch {}
            this.db = null;
          };
          this.db = database;
          this.isAvailable = true;
          this.isInitialized = true;
          this.lastError = null;
          this.refreshStatsInternal(database).finally(() => {
            this.notify();
            resolve(database);
          });
        };

        req.onerror = () => {
          this.db = null;
          this.isAvailable = false;
          this.isInitialized = true;
          this.lastError = req.error?.message || 'Failed to open IndexedDB database.';
          this.notify();
          resolve(null);
        };

        req.onblocked = () => {
          this.lastError = 'IndexedDB upgrade blocked by another open tab.';
          this.notify();
        };
      } catch (err: any) {
        this.db = null;
        this.isAvailable = false;
        this.isInitialized = true;
        this.lastError = err?.message || 'IndexedDB open threw an exception.';
        this.notify();
        resolve(null);
      }
    }).finally(() => {
      this.openPromise = null;
    });

    return this.openPromise;
  }

  private async refreshStatsInternal(database: IDBDatabase): Promise<void> {
    try {
      const [keys, qItems] = await Promise.all([
        this.getAllKeysFromStore(database, IDB_STORES.SHOP_PARTITIONS),
        this.getAllFromStore<PendingSyncQueueItem>(database, IDB_STORES.SYNC_QUEUE),
      ]);
      this.cachedPartitionIds = keys.map(String);
      this.cachedPendingCount = qItems.length;
    } catch {
      // ignore stats read error
    }
  }

  public async refreshDiagnostics(): Promise<IDBDiagnostics> {
    const database = await this.openDatabase();
    if (database) {
      await this.refreshStatsInternal(database);
      this.notify();
    }
    return this.getDiagnostics();
  }

  private getFromStore<T>(database: IDBDatabase, storeName: string, key: string): Promise<T | null> {
    return new Promise((resolve) => {
      try {
        const tx = database.transaction(storeName, 'readonly');
        const store = tx.objectStore(storeName);
        const req = store.get(key);
        req.onsuccess = () => resolve((req.result as T) || null);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }

  private getAllFromStore<T>(database: IDBDatabase, storeName: string): Promise<T[]> {
    return new Promise((resolve) => {
      try {
        const tx = database.transaction(storeName, 'readonly');
        const store = tx.objectStore(storeName);
        const req = store.getAll();
        req.onsuccess = () => resolve(Array.isArray(req.result) ? (req.result as T[]) : []);
        req.onerror = () => resolve([]);
      } catch {
        resolve([]);
      }
    });
  }

  private getAllKeysFromStore(database: IDBDatabase, storeName: string): Promise<IDBValidKey[]> {
    return new Promise((resolve) => {
      try {
        const tx = database.transaction(storeName, 'readonly');
        const store = tx.objectStore(storeName);
        const req = store.getAllKeys();
        req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
        req.onerror = () => resolve([]);
      } catch {
        resolve([]);
      }
    });
  }

  private putInStore(database: IDBDatabase, storeName: string, value: any): Promise<boolean> {
    return new Promise((resolve) => {
      try {
        const tx = database.transaction(storeName, 'readwrite');
        const store = tx.objectStore(storeName);
        store.put(value);
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => {
          this.lastError = tx.error?.message || `IndexedDB write error in ${storeName}`;
          resolve(false);
        };
        tx.onabort = () => resolve(false);
      } catch (err: any) {
        this.lastError = err?.message || `IndexedDB transaction error in ${storeName}`;
        resolve(false);
      }
    });
  }

  private deleteFromStore(database: IDBDatabase, storeName: string, key: string): Promise<boolean> {
    return new Promise((resolve) => {
      try {
        const tx = database.transaction(storeName, 'readwrite');
        const store = tx.objectStore(storeName);
        store.delete(key);
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => resolve(false);
      } catch {
        resolve(false);
      }
    });
  }

  public async saveFullStateSnapshot(params: {
    state: any;
    shopPartitions: Array<Record<string, any> & { shopId: string }>;
    deletedMarkers: DeletionMarker[];
  }): Promise<boolean> {
    const database = await this.openDatabase();
    if (!database) return false;

    const nowIso = new Date().toISOString();
    const ok = await new Promise<boolean>((resolve) => {
      try {
        const tx = database.transaction(
          [IDB_STORES.APP_STATE, IDB_STORES.SHOP_PARTITIONS],
          'readwrite'
        );
        const appStore = tx.objectStore(IDB_STORES.APP_STATE);
        const shopStore = tx.objectStore(IDB_STORES.SHOP_PARTITIONS);

        appStore.put({
          key: 'main_db_state',
          value: params.state,
          updatedAt: nowIso,
        });

        appStore.put({
          key: 'deleted_markers',
          value: params.deletedMarkers,
          updatedAt: nowIso,
        });

        const activeIds = new Set<string>();
        for (const partition of params.shopPartitions) {
          if (!partition || !partition.shopId || partition.shopId === 'all') continue;
          activeIds.add(partition.shopId);
          shopStore.put({
            ...partition,
            updatedAt: nowIso,
          });
        }

        // Prune deleted branches from shop_partitions cleanly if no longer active
        const existingKeysReq = shopStore.getAllKeys();
        existingKeysReq.onsuccess = () => {
          const existingKeys = Array.isArray(existingKeysReq.result) ? existingKeysReq.result : [];
          for (const k of existingKeys) {
            const sKey = String(k);
            if (!activeIds.has(sKey)) {
              shopStore.delete(sKey);
            }
          }
        };

        tx.oncomplete = () => {
          this.cachedPartitionIds = Array.from(activeIds);
          this.lastPersistedAt = nowIso;
          this.lastError = null;
          this.notify();
          resolve(true);
        };
        tx.onerror = () => {
          this.lastError = tx.error?.message || 'IndexedDB snapshot persist failed.';
          this.notify();
          resolve(false);
        };
        tx.onabort = () => resolve(false);
      } catch (err: any) {
        this.lastError = err?.message || 'IndexedDB persist error.';
        this.notify();
        resolve(false);
      }
    });
    return ok;
  }

  public async loadFullStateSnapshot(): Promise<{
    state: any | null;
    deletedMarkers: DeletionMarker[];
    updatedAt?: string;
  }> {
    const database = await this.openDatabase();
    if (!database) return { state: null, deletedMarkers: [] };

    const [mainRecord, markersRecord] = await Promise.all([
      this.getFromStore<{ key: string; value: any; updatedAt?: string }>(
        database,
        IDB_STORES.APP_STATE,
        'main_db_state'
      ),
      this.getFromStore<{ key: string; value: DeletionMarker[]; updatedAt?: string }>(
        database,
        IDB_STORES.APP_STATE,
        'deleted_markers'
      ),
    ]);

    return {
      state: mainRecord?.value || null,
      deletedMarkers: Array.isArray(markersRecord?.value) ? markersRecord.value : [],
      updatedAt: mainRecord?.updatedAt,
    };
  }

  public async getShopPartition(shopId: string): Promise<Record<string, any> | null> {
    const database = await this.openDatabase();
    if (!database) return null;
    return await this.getFromStore<Record<string, any>>(database, IDB_STORES.SHOP_PARTITIONS, shopId);
  }

  public async getAllShopPartitions(): Promise<Array<Record<string, any>>> {
    const database = await this.openDatabase();
    if (!database) return [];
    return await this.getAllFromStore<Record<string, any>>(database, IDB_STORES.SHOP_PARTITIONS);
  }

  public async saveAuditLogs(logs: AuditLogEntry[]): Promise<boolean> {
    const database = await this.openDatabase();
    if (!database) return false;
    return await this.putInStore(database, IDB_STORES.APP_STATE, {
      key: 'audit_logs',
      value: logs.slice(0, 2000),
      updatedAt: new Date().toISOString(),
    });
  }

  public async loadAuditLogs(): Promise<AuditLogEntry[]> {
    const database = await this.openDatabase();
    if (!database) return [];
    const rec = await this.getFromStore<{ key: string; value: AuditLogEntry[] }>(
      database,
      IDB_STORES.APP_STATE,
      'audit_logs'
    );
    return Array.isArray(rec?.value) ? rec.value : [];
  }

  public async savePendingPublicInvoices(map: Record<string, PublicInvoiceReceipt>): Promise<boolean> {
    const database = await this.openDatabase();
    if (!database) return false;
    return await this.putInStore(database, IDB_STORES.APP_STATE, {
      key: 'public_invoice_queue',
      value: map,
      updatedAt: new Date().toISOString(),
    });
  }

  public async loadPendingPublicInvoices(): Promise<Record<string, PublicInvoiceReceipt>> {
    const database = await this.openDatabase();
    if (!database) return {};
    const rec = await this.getFromStore<{ key: string; value: Record<string, PublicInvoiceReceipt> }>(
      database,
      IDB_STORES.APP_STATE,
      'public_invoice_queue'
    );
    return rec?.value && typeof rec.value === 'object' ? rec.value : {};
  }

  // =====================================================
  // Persistent Offline-to-Cloud Sync Queue Operations
  // =====================================================

  public async enqueueSyncOperation(item: PendingSyncQueueItem): Promise<boolean> {
    const database = await this.openDatabase();
    if (!database) return false;
    const ok = await this.putInStore(database, IDB_STORES.SYNC_QUEUE, item);
    if (ok) {
      await this.refreshStatsInternal(database);
      this.notify();
    }
    return ok;
  }

  public async getPendingSyncQueue(shopId?: string): Promise<PendingSyncQueueItem[]> {
    const database = await this.openDatabase();
    if (!database) return [];
    const all = await this.getAllFromStore<PendingSyncQueueItem>(database, IDB_STORES.SYNC_QUEUE);
    const sorted = all.sort((a, b) => (a.queuedAt || '').localeCompare(b.queuedAt || ''));
    if (!shopId) return sorted;
    return sorted.filter((q) => q.shopId === shopId);
  }

  public async removeSyncOperations(ids: string[]): Promise<boolean> {
    if (!ids.length) return true;
    const database = await this.openDatabase();
    if (!database) return false;
    const ok = await new Promise<boolean>((resolve) => {
      try {
        const tx = database.transaction(IDB_STORES.SYNC_QUEUE, 'readwrite');
        const store = tx.objectStore(IDB_STORES.SYNC_QUEUE);
        for (const id of ids) {
          store.delete(id);
        }
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => resolve(false);
      } catch {
        resolve(false);
      }
    });
    if (ok) {
      await this.refreshStatsInternal(database);
      this.notify();
    }
    return ok;
  }

  public async clearSyncQueueForShop(shopId: string): Promise<boolean> {
    const items = await this.getPendingSyncQueue(shopId);
    if (items.length === 0) return true;
    return await this.removeSyncOperations(items.map((i) => i.id));
  }

  public async markSyncQueueFailed(ids: string[], errorMsg: string): Promise<void> {
    if (!ids.length) return;
    const database = await this.openDatabase();
    if (!database) return;
    const all = await this.getPendingSyncQueue();
    const idSet = new Set(ids);
    const nowIso = new Date().toISOString();
    await new Promise<void>((resolve) => {
      try {
        const tx = database.transaction(IDB_STORES.SYNC_QUEUE, 'readwrite');
        const store = tx.objectStore(IDB_STORES.SYNC_QUEUE);
        for (const item of all) {
          if (idSet.has(item.id)) {
            store.put({
              ...item,
              attempts: (item.attempts || 0) + 1,
              lastError: errorMsg,
              updatedAt: nowIso,
              status: 'retrying',
            });
          }
        }
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
    await this.refreshStatsInternal(database);
    this.notify();
  }

  // =====================================================
  // Sync Watermarks (Read-Cost Optimization)
  // =====================================================

  public async getSyncWatermark(shopId: string): Promise<ShopSyncWatermark | null> {
    const database = await this.openDatabase();
    if (!database) return null;
    return await this.getFromStore<ShopSyncWatermark>(
      database,
      IDB_STORES.SYNC_META,
      `watermark_${shopId}`
    );
  }

  public async saveSyncWatermark(watermark: ShopSyncWatermark): Promise<boolean> {
    const database = await this.openDatabase();
    if (!database) return false;
    return await this.putInStore(database, IDB_STORES.SYNC_META, watermark);
  }

  public async getAllSyncWatermarks(): Promise<ShopSyncWatermark[]> {
    const database = await this.openDatabase();
    if (!database) return [];
    const all = await this.getAllFromStore<any>(database, IDB_STORES.SYNC_META);
    return all.filter((item) => item && typeof item.key === 'string' && item.key.startsWith('watermark_'));
  }

  public async getCachedShard(
    docId: string,
    expectedChecksum?: string
  ): Promise<Record<string, any> | null> {
    const database = await this.openDatabase();
    if (!database) return null;
    const rec = await this.getFromStore<{
      key: string;
      docId: string;
      shopScope: string;
      checksum?: string;
      collections: Record<string, any>;
    }>(database, IDB_STORES.SYNC_META, `shard_cache_${docId}`);
    if (!rec?.collections) return null;
    if (expectedChecksum) {
      if (rec.checksum) {
        if (rec.checksum !== expectedChecksum) return null;
      } else if (!docId.endsWith(`_${expectedChecksum}`)) {
        return null;
      }
    }
    return rec.collections;
  }

  public async saveCachedShard(
    shopScope: string,
    docId: string,
    collections: Record<string, any>,
    checksum?: string
  ): Promise<boolean> {
    const database = await this.openDatabase();
    if (!database) return false;
    return await this.putInStore(database, IDB_STORES.SYNC_META, {
      key: `shard_cache_${docId}`,
      docId,
      shopScope,
      ...(checksum ? { checksum } : {}),
      collections,
      cachedAt: new Date().toISOString(),
    });
  }

  public async pruneCachedShardsForScope(
    shopScope: string,
    activeDocIds: Set<string>
  ): Promise<void> {
    const database = await this.openDatabase();
    if (!database) return;
    try {
      const all = await this.getAllFromStore<any>(database, IDB_STORES.SYNC_META);
      for (const item of all) {
        if (
          item &&
          typeof item.key === 'string' &&
          item.key.startsWith('shard_cache_') &&
          item.shopScope === shopScope &&
          !activeDocIds.has(item.docId)
        ) {
          await this.deleteFromStore(database, IDB_STORES.SYNC_META, item.key);
        }
      }
    } catch {
      // ignore non-critical cache prune error
    }
  }

  // =====================================================
  // Quick Purchase Original Bill File Attachment Store
  // =====================================================

  public async savePurchaseAttachment(params: {
    id: string;
    fileName: string;
    mimeType: string;
    fileSize: number;
    dataUrl: string;
    uploadedAt: string;
  }): Promise<boolean> {
    const recordKey = `purchase_bill_att_${params.id}`;
    const database = await this.openDatabase();
    if (database) {
      const ok = await this.putInStore(database, IDB_STORES.APP_STATE, {
        key: recordKey,
        value: params,
        updatedAt: params.uploadedAt,
      });
      if (ok) return true;
    }
    // Fallback for restricted/private contexts when attachment is small enough
    try {
      if (typeof localStorage !== 'undefined' && params.dataUrl.length <= 450 * 1024) {
        localStorage.setItem(recordKey, JSON.stringify(params));
        return true;
      }
    } catch {
      // ignore quota errors
    }
    return false;
  }

  public async getPurchaseAttachment(attachmentId: string): Promise<{
    id: string;
    fileName: string;
    mimeType: string;
    fileSize: number;
    dataUrl: string;
    uploadedAt: string;
  } | null> {
    if (!attachmentId) return null;
    const recordKey = `purchase_bill_att_${attachmentId}`;
    const database = await this.openDatabase();
    if (database) {
      const rec = await this.getFromStore<{ key: string; value: any }>(
        database,
        IDB_STORES.APP_STATE,
        recordKey
      );
      if (rec?.value) return rec.value;
    }
    try {
      if (typeof localStorage !== 'undefined') {
        const raw = localStorage.getItem(recordKey);
        if (raw) return JSON.parse(raw);
      }
    } catch {
      // ignore
    }
    return null;
  }

  public async deletePurchaseAttachment(attachmentId: string): Promise<boolean> {
    if (!attachmentId) return false;
    const recordKey = `purchase_bill_att_${attachmentId}`;
    const database = await this.openDatabase();
    let ok = false;
    if (database) {
      ok = await this.deleteFromStore(database, IDB_STORES.APP_STATE, recordKey);
    }
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem(recordKey);
      }
    } catch {
      // ignore
    }
    return ok;
  }

  /**
   * Completely wipes all IndexedDB stores (app_state, shop_partitions, sync_queue, sync_meta)
   * and clears purchase attachment fallback keys during a full Super Admin clean data reset.
   */
  public async clearAllDataForCleanReset(): Promise<boolean> {
    if (typeof localStorage !== 'undefined') {
      try {
        const keysToRemove: string[] = [];
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i);
          if (k && k.startsWith('purchase_bill_att_')) {
            keysToRemove.push(k);
          }
        }
        keysToRemove.forEach((k) => localStorage.removeItem(k));
      } catch {
        // ignore localStorage cleanup errors
      }
    }

    const database = await this.openDatabase();
    if (!database) {
      this.cachedPartitionIds = [];
      this.cachedPendingCount = 0;
      this.lastPersistedAt = null;
      this.notify();
      return false;
    }

    const ok = await new Promise<boolean>((resolve) => {
      let settled = false;
      const finish = (result: boolean) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(result);
      };
      const timer = setTimeout(() => {
        this.lastError = 'IndexedDB clear transaction timed out.';
        finish(false);
      }, 10000);

      try {
        const tx = database.transaction(
          [
            IDB_STORES.APP_STATE,
            IDB_STORES.SHOP_PARTITIONS,
            IDB_STORES.SYNC_QUEUE,
            IDB_STORES.SYNC_META,
          ],
          'readwrite'
        );
        tx.objectStore(IDB_STORES.APP_STATE).clear();
        tx.objectStore(IDB_STORES.SHOP_PARTITIONS).clear();
        tx.objectStore(IDB_STORES.SYNC_QUEUE).clear();
        tx.objectStore(IDB_STORES.SYNC_META).clear();

        tx.oncomplete = () => finish(true);
        tx.onerror = () => {
          this.lastError = tx.error?.message || 'Failed to clear IndexedDB stores.';
          finish(false);
        };
        tx.onabort = () => finish(false);
      } catch (err: any) {
        this.lastError = err?.message || 'IndexedDB clear transaction error.';
        finish(false);
      }
    });

    this.cachedPartitionIds = [];
    this.cachedPendingCount = 0;
    this.lastPersistedAt = null;
    if (ok) {
      this.lastError = null;
    }

    // Safely delete any legacy/stray non-Firebase IndexedDB databases while keeping Firebase Auth SDK DBs intact
    if (typeof indexedDB !== 'undefined' && typeof (indexedDB as any).databases === 'function') {
      try {
        const dbs: Array<{ name?: string }> = await Promise.race([
          (indexedDB as any).databases(),
          new Promise<any[]>((resolve) => setTimeout(() => resolve([]), 3000)),
        ]);
        if (Array.isArray(dbs)) {
          for (const dbInfo of dbs) {
            const dbName = String(dbInfo?.name || '').trim();
            if (
              !dbName ||
              dbName === IDB_DATABASE_NAME ||
              dbName.toLowerCase().startsWith('firebase')
            ) {
              continue;
            }
            await new Promise<void>((resolve) => {
              let done = false;
              const finish = () => {
                if (!done) {
                  done = true;
                  resolve();
                }
              };
              const t = setTimeout(finish, 2000);
              try {
                const delReq = indexedDB.deleteDatabase(dbName);
                delReq.onsuccess = () => {
                  clearTimeout(t);
                  finish();
                };
                delReq.onerror = () => {
                  clearTimeout(t);
                  finish();
                };
                delReq.onblocked = () => {
                  clearTimeout(t);
                  finish();
                };
              } catch {
                clearTimeout(t);
                finish();
              }
            });
          }
        }
      } catch {
        // ignore unsupported indexedDB.databases() environments
      }
    }

    this.notify();
    return ok;
  }
}

export const idbStorage = new IndexedDBStorageManager();
