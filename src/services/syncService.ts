import { doc, getDoc, setDoc, deleteDoc, onSnapshot, Unsubscribe } from 'firebase/firestore';
import { db, auth } from '../firebase';
import { storage } from './storage';
import { sanitizeForFirestore } from '../utils/firestoreSanitizer';
import { flushPendingPublicInvoices } from './publicInvoiceService';

export interface SyncStatusState {
  isOnline: boolean;
  isSyncing: boolean;
  lastSyncTime: Date | null;
  hasPendingChanges: boolean;
  error: string | null;
}

type SyncListener = (state: SyncStatusState) => void;

class SyncService {
  private isOnline: boolean = typeof navigator !== 'undefined' ? navigator.onLine : true;
  private isSyncing: boolean = false;
  private lastSyncTime: Date | null = null;
  private hasPendingChanges: boolean = false;
  private hasPendingSyncRequest: boolean = false;
  private activeSyncPromise: Promise<{ success: boolean; error?: string }> | null = null;
  private error: string | null = null;
  private listeners: Set<SyncListener> = new Set();
  private debounceTimer: any = null;
  private periodicTimer: any = null;
  private isMergingFromCloud: boolean = false;
  private clientId: string = `client_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
  private unsubscribeSnapshot: Unsubscribe | null = null;
  private unsubscribeGlobalSnapshot: Unsubscribe | null = null;
  private currentListenedShopId: string | null = null;

  constructor() {
    this.init();
  }

  private init() {
    // Restore persistent sync metadata
    try {
      const savedPending = localStorage.getItem('quickline_pending_sync_v1');
      if (savedPending === 'true') {
        this.hasPendingChanges = true;
      }
      const savedTime = localStorage.getItem('quickline_last_sync_time_v1');
      if (savedTime) {
        this.lastSyncTime = new Date(savedTime);
      }
    } catch {}

    if (typeof window !== 'undefined') {
      window.addEventListener('online', () => {
        this.isOnline = true;
        this.error = null;
        this.notify();
        this.setupRealtimeListeners();
        // Automatically sync pending offline changes as soon as connection is restored
        this.triggerSync(300);
        flushPendingPublicInvoices().catch(() => {});
      });

      window.addEventListener('offline', () => {
        this.isOnline = false;
        this.notify();
      });

      // Periodic check: sync every 60s only if online and pending changes exist
      this.periodicTimer = setInterval(() => {
        if (this.isOnline && !this.isSyncing && this.hasPendingChanges) {
          this.syncWithFirebase();
        }
      }, 60000);
    }

    // Listen to local storage modifications
    storage.subscribe(() => {
      if (this.isMergingFromCloud) return;
      const currentShop = storage.getActiveShopId() || 'branch_1';
      const clean = currentShop.replace(/[^a-zA-Z0-9_\-]/g, '_') || 'branch_1';
      if (clean !== this.currentListenedShopId) {
        this.setupRealtimeListeners();
      }
      this.markPendingChange();
    });

    // Listen to Firebase Auth state to trigger immediate sync and bind listeners when user logs in
    try {
      auth.onAuthStateChanged((user) => {
        if (user && this.isOnline) {
          // Allow authService to finalize assigned shop selection before triggering sync
          setTimeout(() => {
            this.setupRealtimeListeners();
            this.triggerSync(400);
            flushPendingPublicInvoices().catch(() => {});
          }, 350);
        } else if (!user) {
          // Clean up real-time Firestore listeners on logout
          this.cleanupRealtimeListeners();
        }
      });
    } catch {}

    // Initialize real-time listeners for instant multi-device cross-updates
    this.setupRealtimeListeners();

    // Initial background sync if online
    if (this.isOnline) {
      setTimeout(() => {
        this.syncWithFirebase();
      }, 1200);
    }
  }

  /**
   * Cleans up active real-time Firestore snapshot listeners on logout or shop switching.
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
    this.currentListenedShopId = null;
  }

  /**
   * Subscribes to real-time Firestore changes for the active shop.
   * When data is created on PC, it instantly pushes to Firestore,
   * which fires this real-time listener on Mobile (and vice versa).
   */
  public setupRealtimeListeners() {
    if (typeof window === 'undefined') return;

    // Only attach authenticated snapshot listeners to avoid permission errors
    if (!auth.currentUser) {
      this.cleanupRealtimeListeners();
      return;
    }

    const activeShopId = storage.getActiveShopId() || 'branch_1';
    const cleanShopId = activeShopId.replace(/[^a-zA-Z0-9_\-]/g, '_') || 'branch_1';

    if (this.currentListenedShopId === cleanShopId && this.unsubscribeSnapshot) {
      return;
    }

    this.cleanupRealtimeListeners();
    this.currentListenedShopId = cleanShopId;

    try {
      const shopSnapRef = doc(db, 'store_sync', `snapshot_${cleanShopId}`);
      this.unsubscribeSnapshot = onSnapshot(
        shopSnapRef,
        (snap) => {
          if (!snap.exists()) return;
          const data = snap.data();
          if (!data || !data.payload) return;

          // Prevent loop by checking if this update was pushed by this exact client instance
          const senderClientId = data.payload?._syncMeta?.clientId;
          if (senderClientId && senderClientId === this.clientId) {
            return;
          }

          // Merge incoming multi-device data without creating duplicate records or invoices
          this.isMergingFromCloud = true;
          try {
            const result = storage.mergeFromCloud(data.payload);
            if (result.updated) {
              this.lastSyncTime = new Date();
              this.hasPendingChanges = false;
              try {
                localStorage.setItem('quickline_last_sync_time_v1', this.lastSyncTime.toISOString());
                localStorage.removeItem('quickline_pending_sync_v1');
              } catch {}
              this.notify();
            }
          } catch (err) {
            console.warn('Real-time sync merge note:', err);
          } finally {
            this.isMergingFromCloud = false;
          }
        },
        (error) => {
          console.warn('Real-time sync listener note:', error?.message || error);
        }
      );

      // Only Super Admin is authorized to listen to global snapshot_all
      if (storage.isSuperAdmin() && cleanShopId !== 'all') {
        const globalSnapRef = doc(db, 'store_sync', 'snapshot_all');
        this.unsubscribeGlobalSnapshot = onSnapshot(
          globalSnapRef,
          (snap) => {
            if (!snap.exists()) return;
            const data = snap.data();
            if (!data || !data.payload) return;

            const senderClientId = data.payload?._syncMeta?.clientId;
            if (senderClientId && senderClientId === this.clientId) {
              return;
            }

            this.isMergingFromCloud = true;
            try {
              // Merge shared global branches & product catalog (without overwriting shop-specific settings)
              const result = storage.mergeFromCloud({
                deleted_markers: data.payload.deleted_markers,
                branches: data.payload.branches,
                product_categories: data.payload.product_categories,
                product_brands: data.payload.product_brands,
              });
              if (result.updated) {
                this.notify();
              }
            } catch (err) {
              console.warn('Global real-time sync listener note:', err);
            } finally {
              this.isMergingFromCloud = false;
            }
          },
          (error) => {
            console.warn('Global real-time sync listener note:', error?.message || error);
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
    return {
      isOnline: this.isOnline,
      isSyncing: this.isSyncing,
      lastSyncTime: this.lastSyncTime,
      hasPendingChanges: this.hasPendingChanges,
      error: this.error,
    };
  }

  public markPendingChange() {
    this.hasPendingChanges = true;
    try {
      localStorage.setItem('quickline_pending_sync_v1', 'true');
    } catch {}
    this.notify();

    if (this.isOnline) {
      this.triggerSync(500);
    }
  }

  public triggerSync(delayMs: number = 0) {
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }
    if (delayMs > 0) {
      this.debounceTimer = setTimeout(() => {
        this.syncWithFirebase();
      }, delayMs);
    } else {
      this.syncWithFirebase();
    }
  }

  /**
   * Performs non-blocking, multi-device bi-directional sync with the existing Firebase project.
   * Guarantees that local storage remains the primary working data.
   * Eliminates duplicate records and duplicate invoices during sync.
   */
  public async syncWithFirebase(): Promise<{ success: boolean; error?: string }> {
    if (this.isSyncing && this.activeSyncPromise) {
      this.hasPendingSyncRequest = true;
      return await this.activeSyncPromise;
    }

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      this.isOnline = false;
      this.notify();
      return { success: false, error: 'Offline: Data saved locally. Will sync when online.' };
    }

    this.isSyncing = true;
    this.error = null;
    this.notify();

    const hadPendingChanges = this.hasPendingChanges;
    let shopSnapExists = false;
    let pullSuccessful = false;

    const syncWorker = async (): Promise<{ success: boolean; error?: string }> => {
      const activeShopId = storage.getActiveShopId() || 'branch_1';
      const cleanShopId = activeShopId.replace(/[^a-zA-Z0-9_\-]/g, '_') || 'branch_1';
      const isSuper = storage.isSuperAdmin();

      let existingOwnerId: string | null = null;
      let existingGlobalOwnerId: string | null = null;

      // 1. PULL FROM FIRESTORE (Non-duplicating merge into local storage)
      try {
        // Pull active shop snapshot
        const shopSnapRef = doc(db, 'store_sync', `snapshot_${cleanShopId}`);
        const shopSnap = await getDoc(shopSnapRef);
        pullSuccessful = true;

        if (shopSnap.exists()) {
          shopSnapExists = true;
          const data = shopSnap.data();
          if (data) {
            existingOwnerId = data.ownerId || null;
            if (data.payload) {
              const senderClientId = data.payload?._syncMeta?.clientId;
              if (!senderClientId || senderClientId !== this.clientId) {
                this.isMergingFromCloud = true;
                try {
                  storage.mergeFromCloud(data.payload);
                } finally {
                  this.isMergingFromCloud = false;
                }
              }
            }
          }
        }

        // Only Super Admin is authorized to pull the consolidated global snapshot
        if (isSuper) {
          const globalSnapRef = doc(db, 'store_sync', 'snapshot_all');
          const globalSnap = await getDoc(globalSnapRef);
          if (globalSnap.exists()) {
            const gData = globalSnap.data();
            if (gData) {
              existingGlobalOwnerId = gData.ownerId || null;
              if (gData.payload && cleanShopId !== 'all') {
                const senderClientId = gData.payload?._syncMeta?.clientId;
                if (!senderClientId || senderClientId !== this.clientId) {
                  this.isMergingFromCloud = true;
                  try {
                    // Merge global branches, catalog
                    storage.mergeFromCloud({
                      deleted_markers: gData.payload.deleted_markers,
                      branches: gData.payload.branches,
                      users: gData.payload.users,
                      product_categories: gData.payload.product_categories,
                      product_brands: gData.payload.product_brands,
                    });
                  } finally {
                    this.isMergingFromCloud = false;
                  }
                }
              }
            }
          }
        }
      } catch (pullErr: any) {
        pullSuccessful = false;
        console.warn('Sync pull error:', pullErr?.message || pullErr);
        // STRICT PROTECTION: A failed cloud read MUST NEVER cause local data to overwrite existing cloud data!
        throw new Error(`Cloud read failed: ${pullErr?.message || 'Unable to verify cloud data'}`);
      }

      // 2. PUSH TO FIRESTORE (Only if cloud read succeeded AND (we have pending local changes OR verified missing cloud doc))
      const shouldPush = pullSuccessful && (hadPendingChanges || !shopSnapExists);

      if (shouldPush) {
        if (!auth.currentUser) {
          // If unauthenticated in Firebase Auth, cannot write due to security rules; defer push
          return { success: true };
        }

        const shopData = storage.getShopDataForSync(activeShopId);
        shopData._syncMeta = {
          clientId: this.clientId,
          timestamp: Date.now(),
        };

        const currentUid = auth.currentUser.uid;
        const ownerId = existingOwnerId || currentUid;
        const currentUserEmail = auth.currentUser.email || storage.getActiveUser()?.email || 'admin@quicklinephone.com';

        if (cleanShopId !== 'all') {
          const snapshotDoc = {
            id: `snapshot_${cleanShopId}`,
            shopId: activeShopId,
            ownerId: ownerId,
            updatedByEmail: currentUserEmail,
            payload: shopData,
            updatedAt: new Date().toISOString(),
          };

          const cleanSnapshotDoc = sanitizeForFirestore(snapshotDoc);
          await setDoc(doc(db, 'store_sync', `snapshot_${cleanShopId}`), cleanSnapshotDoc, { merge: true });
        }

        // If Super Admin, also publish consolidated global snapshot
        if (isSuper) {
          const globalData = storage.getShopDataForSync('all');
          globalData._syncMeta = {
            clientId: this.clientId,
            timestamp: Date.now(),
          };
          const globalDoc = {
            id: 'snapshot_all',
            shopId: 'all',
            ownerId: existingGlobalOwnerId || ownerId,
            updatedByEmail: currentUserEmail,
            payload: globalData,
            updatedAt: new Date().toISOString(),
          };
          const cleanGlobalDoc = sanitizeForFirestore(globalDoc);
          await setDoc(doc(db, 'store_sync', 'snapshot_all'), cleanGlobalDoc, { merge: true });
        }
      }

      // Sync successful: mark local state as synced if no queued request arrived during push
      this.lastSyncTime = new Date();
      this.error = null;
      if (!this.hasPendingSyncRequest) {
        this.hasPendingChanges = false;
        try {
          localStorage.removeItem('quickline_pending_sync_v1');
          localStorage.setItem('quickline_last_sync_time_v1', this.lastSyncTime.toISOString());
        } catch {}
      }

      return { success: true };
    };

    const timeoutLimit = new Promise<{ success: boolean; error?: string }>((_, reject) =>
      setTimeout(() => reject(new Error('Cloud sync request timed out (>12000ms).')), 12000)
    );

    const executeSync = async (): Promise<{ success: boolean; error?: string }> => {
      try {
        return await Promise.race([syncWorker(), timeoutLimit]);
      } catch (err: any) {
        const errMsg = err?.message || 'Sync encountered a temporary cloud error.';
        console.warn('Firebase sync deferred:', errMsg);

        // Keep hasPendingChanges = true so when network reconnects, sync retries
        this.hasPendingChanges = true;
        this.error = errMsg;
        return { success: false, error: errMsg };
      } finally {
        this.isSyncing = false;
        this.activeSyncPromise = null;
        if (this.hasPendingSyncRequest) {
          this.hasPendingSyncRequest = false;
          this.hasPendingChanges = true;
          // Avoid tight infinite loops; wait at least 5s before retrying
          setTimeout(() => this.triggerSync(100), 5000);
        }
        this.notify();
      }
    };

    this.activeSyncPromise = executeSync();
    return await this.activeSyncPromise;
  }

  /**
   * Authoritatively deletes a shop and all associated snapshots from central Firestore.
   * Guarantees that the shop is permanently removed from 'shops' collection,
   * its store_sync snapshot document is deleted, and the global snapshot_all document
   * is updated with a tombstone so no device or browser ever resurrects the deleted shop.
   */
  public async deleteShopFromCloud(shopId: string): Promise<{ success: boolean; error?: string }> {
    if (!shopId || shopId === 'branch_1') {
      return { success: false, error: 'Main branch cannot be deleted.' };
    }
    const cleanShopId = shopId.replace(/[^a-zA-Z0-9_\-]/g, '_');

    try {
      const currentUserEmail = auth.currentUser?.email || storage.getActiveUser()?.email || 'admin@quicklinephone.com';
      const currentUid = auth.currentUser?.uid || 'super_admin';

      // 1. Delete shop document from 'shops' collection
      try {
        await deleteDoc(doc(db, 'shops', shopId));
      } catch (err) {
        console.warn('Note deleting shop doc:', err);
      }
      if (cleanShopId !== shopId) {
        try {
          await deleteDoc(doc(db, 'shops', cleanShopId));
        } catch {}
      }

      // 2. Delete the shop's individual store_sync snapshot document
      try {
        await deleteDoc(doc(db, 'store_sync', `snapshot_${cleanShopId}`));
      } catch (err) {
        console.warn('Note deleting shop snapshot doc:', err);
      }

      // 3. Immediately publish authoritative global snapshot_all with the shop removed
      const globalData = storage.getShopDataForSync('all');
      globalData._syncMeta = {
        clientId: this.clientId,
        timestamp: Date.now(),
      };

      // Filter out the deleted shop from branches
      if (Array.isArray(globalData.branches)) {
        globalData.branches = globalData.branches.filter(
          (b: any) => b && b.id !== shopId && b.id !== cleanShopId
        );
      }

      // Ensure tombstone is present in deleted_markers
      if (!Array.isArray(globalData.deleted_markers)) {
        globalData.deleted_markers = [];
      }
      const hasMarker = globalData.deleted_markers.some(
        (m: any) => m && m.id === shopId && m.collection === 'branches'
      );
      if (!hasMarker) {
        globalData.deleted_markers.push({
          id: shopId,
          collection: 'branches',
          shopId: 'all',
          deletedAt: new Date().toISOString(),
        });
      }

      // Remove any shop-scoped users from global snapshot payload
      if (Array.isArray(globalData.users)) {
        globalData.users = globalData.users.filter(
          (u: any) => u && u.shopId !== shopId && u.shopId !== cleanShopId
        );
      }

      const globalDoc = {
        id: 'snapshot_all',
        shopId: 'all',
        ownerId: currentUid,
        updatedByEmail: currentUserEmail,
        payload: globalData,
        updatedAt: new Date().toISOString(),
      };

      const cleanGlobalDoc = sanitizeForFirestore(globalDoc);
      await setDoc(doc(db, 'store_sync', 'snapshot_all'), cleanGlobalDoc, { merge: true });

      this.lastSyncTime = new Date();
      this.hasPendingChanges = false;
      try {
        localStorage.removeItem('quickline_pending_sync_v1');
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
   * Authoritatively pushes a newly created or updated shop to central Firestore.
   * Updates 'shops/{shopId}', initializes 'store_sync/snapshot_{cleanShopId}',
   * and publishes to 'store_sync/snapshot_all' so all other devices receive the shop instantly.
   */
  public async pushShopToCloud(shop: any): Promise<{ success: boolean; error?: string }> {
    if (!shop || !shop.id) {
      return { success: false, error: 'Invalid shop data.' };
    }
    const cleanShopId = shop.id.replace(/[^a-zA-Z0-9_\-]/g, '_');

    try {
      const currentUserEmail = auth.currentUser?.email || storage.getActiveUser()?.email || 'admin@quicklinephone.com';
      const currentUid = auth.currentUser?.uid || 'super_admin';

      // 1. Write to 'shops' collection
      const cleanShopDoc = sanitizeForFirestore({
        ...shop,
        updatedAt: new Date().toISOString(),
      });
      await setDoc(doc(db, 'shops', shop.id), cleanShopDoc, { merge: true });

      // 2. Initialize shop-specific store_sync snapshot document
      const shopData = storage.getShopDataForSync(shop.id);
      shopData._syncMeta = {
        clientId: this.clientId,
        timestamp: Date.now(),
      };
      const snapshotDoc = {
        id: `snapshot_${cleanShopId}`,
        shopId: shop.id,
        ownerId: currentUid,
        updatedByEmail: currentUserEmail,
        payload: shopData,
        updatedAt: new Date().toISOString(),
      };
      await setDoc(doc(db, 'store_sync', `snapshot_${cleanShopId}`), sanitizeForFirestore(snapshotDoc), { merge: true });

      // 3. Publish to global snapshot_all so all devices see the new shop
      const globalData = storage.getShopDataForSync('all');
      globalData._syncMeta = {
        clientId: this.clientId,
        timestamp: Date.now(),
      };
      const globalDoc = {
        id: 'snapshot_all',
        shopId: 'all',
        ownerId: currentUid,
        updatedByEmail: currentUserEmail,
        payload: globalData,
        updatedAt: new Date().toISOString(),
      };
      await setDoc(doc(db, 'store_sync', 'snapshot_all'), sanitizeForFirestore(globalDoc), { merge: true });

      this.lastSyncTime = new Date();
      this.hasPendingChanges = false;
      try {
        localStorage.removeItem('quickline_pending_sync_v1');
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
      // Diagnostic probe doc that has allow read, write: if isValidId(docId) in firestore.rules
      const targetDocRef = doc(db, 'test', 'connection');

      const timeoutPromise = new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('Cloud response timed out (>8000ms)')), 8000)
      );

      // Perform real round-trip probe with automatic retry if initial offline handshake occurs
      try {
        await Promise.race([getDoc(targetDocRef), timeoutPromise]);
      } catch (firstErr: any) {
        if (firstErr?.message?.includes('offline') || firstErr?.message?.includes('timed out')) {
          // Wait 300ms and try once more after socket establishes
          await new Promise((r) => setTimeout(r, 300));
          await Promise.race([getDoc(targetDocRef), timeoutPromise]);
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

  /**
   * Retrieves the latest recorded cloud connection test result.
   */
  public getLastTestInfo(): { success: boolean; latencyMs?: number; error?: string; timestamp: string } | null {
    try {
      const raw = localStorage.getItem('quickline_last_cloud_test_v1');
      if (raw) return JSON.parse(raw);
    } catch {}
    return null;
  }
}

export const syncService = new SyncService();
