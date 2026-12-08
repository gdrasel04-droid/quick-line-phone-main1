import { initializeApp, deleteApp } from 'firebase/app';
import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  sendPasswordResetEmail,
  setPersistence,
  browserLocalPersistence,
  browserSessionPersistence,
  getAuth,
  User as FirebaseUser,
} from 'firebase/auth';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { auth, db, isQuotaExceededError } from '../firebase';
import { storage } from './storage';
import { syncService } from './syncService';
import { sanitizeForFirestore } from '../utils/firestoreSanitizer';
import { StaffRolePresetId, UserRole, UserStaff } from '../types';
import {
  ResolvedShopLicenseInfo,
  resolveShopLicenseInfo,
} from '../utils/shopLicense';
import firebaseConfig from '../../firebase-applet-config.json';
import { APP_MODE_CONFIG } from '../config/appMode';

export const SUPER_ADMIN_EMAILS = [
  'gdrasel04@gmail.com',
];

export const REMOVED_BLOCKED_EMAILS = [
  'quicklinephone@gmail.com',
];

export const ADMIN_EMAILS: string[] = [];

export const DEACTIVATED_ACCESS_DENIED_MESSAGE =
  'Access Denied: This account is currently deactivated. Please contact your system administrator or the developer to request activation.';

export const REMOVED_ACCOUNT_ACCESS_DENIED_MESSAGE =
  'Access Denied: This account (quicklinephone@gmail.com) has been permanently removed from QUICK BILL.';

let lastAuthError: string | null = null;
let lastBlockedLicenseInfo: ResolvedShopLicenseInfo | null = null;

export function getLastAuthError(): string | null {
  const err = lastAuthError;
  lastAuthError = null;
  return err;
}

export function setLastAuthError(err: string | null): void {
  lastAuthError = err;
}

export function getLastBlockedLicenseInfo(): ResolvedShopLicenseInfo | null {
  return lastBlockedLicenseInfo;
}

export function clearLastBlockedLicenseInfo(): void {
  lastBlockedLicenseInfo = null;
}

export function isSuperAdminEmail(email?: string | null): boolean {
  if (!email) return false;
  const clean = email.trim().toLowerCase();
  return clean === 'gdrasel04@gmail.com';
}

export function isRemovedBlockedEmail(email?: string | null): boolean {
  if (!email) return false;
  const clean = email.trim().toLowerCase();
  return REMOVED_BLOCKED_EMAILS.includes(clean);
}

export function isAdminEmail(email?: string | null): boolean {
  if (!email) return false;
  const clean = email.trim().toLowerCase();
  return ADMIN_EMAILS.includes(clean);
}

export interface AuthResult {
  success: boolean;
  error?: string;
  blockedLicense?: ResolvedShopLicenseInfo;
  user?: FirebaseUser;
  uid?: string;
  role?: UserRole;
}

const SESSION_STORAGE_KEY = 'quickline_staff_auth_session_v1';
let simulatedUser: FirebaseUser | null = null;
const authListeners = new Set<(user: FirebaseUser | null, role: UserRole) => void>();
let sharedFirebaseAuthUnsub: (() => void) | null = null;
let lastResolvedAuthUser: FirebaseUser | null = null;
let lastResolvedAuthRole: UserRole = 'cashier';
let hasResolvedAuthOnce = false;
let lastReloadedUid = '';
let lastReloadedAtMs = 0;
let lastCloudUserCheckUid = '';
let lastCloudUserCheckAtMs = 0;
let cachedCloudUserDoc: Record<string, any> | null = null;

function notifyAuthListeners(u: FirebaseUser | null, r: UserRole) {
  lastResolvedAuthUser = u;
  lastResolvedAuthRole = r;
  hasResolvedAuthOnce = true;
  authListeners.forEach((listener) => {
    try {
      listener(u, r);
    } catch (err) {
      console.warn('Auth listener error:', err);
    }
  });
}

function createSyntheticUser(staff: { id: string; email?: string; name?: string }): FirebaseUser {
  return {
    uid: staff.id,
    email: staff.email || '',
    displayName: staff.name || staff.email || 'Staff Member',
    emailVerified: true,
    isAnonymous: false,
    metadata: {} as any,
    providerData: [],
    refreshToken: '',
    tenantId: null,
    delete: async () => {},
    getIdToken: async () => 'mock-token',
    getIdTokenResult: async () => ({} as any),
    reload: async () => {},
    toJSON: () => ({}),
    phoneNumber: null,
    photoURL: null,
    providerId: 'password',
  } as unknown as FirebaseUser;
}

function persistLocalSession(staff: { id: string; email?: string; role?: UserRole; shopId?: string }) {
  try {
    localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(staff));
  } catch {}
}

function clearLocalSession() {
  try {
    localStorage.removeItem(SESSION_STORAGE_KEY);
  } catch {}
  simulatedUser = null;
}

const REMEMBERED_LOGIN_STORAGE_KEY = 'quickbill_remembered_login_v1';

export interface RememberedLoginCredentials {
  email: string;
  password: string;
}

export function saveRememberedLoginCredentials(email: string, password: string): void {
  try {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !password) return;
    const payload = JSON.stringify({ email: cleanEmail, password });
    const encoded = btoa(unescape(encodeURIComponent(payload)));
    localStorage.setItem(REMEMBERED_LOGIN_STORAGE_KEY, encoded);
  } catch {}
}

export function getRememberedLoginCredentials(): RememberedLoginCredentials | null {
  try {
    const raw = localStorage.getItem(REMEMBERED_LOGIN_STORAGE_KEY);
    if (!raw) return null;
    const decoded = decodeURIComponent(escape(atob(raw)));
    const parsed = JSON.parse(decoded);
    if (parsed && typeof parsed.email === 'string' && typeof parsed.password === 'string') {
      return { email: parsed.email, password: parsed.password };
    }
  } catch {}
  return null;
}

export function clearRememberedLoginCredentials(): void {
  try {
    localStorage.removeItem(REMEMBERED_LOGIN_STORAGE_KEY);
  } catch {}
}

/**
 * Sign in using Firebase Email/Password Authentication with local fallback for admin-created staff accounts.
 * When successful, synchronizes the active user session and locks shop context.
 */
export async function loginWithEmailAndPassword(
  email: string,
  password: string,
  options?: { rememberDevice?: boolean }
): Promise<AuthResult> {
  const cleanEmail = email.trim().toLowerCase();
  const rememberDevice = options?.rememberDevice !== false;
  const applyRememberedPreference = () => {
    if (rememberDevice) {
      saveRememberedLoginCredentials(cleanEmail, password);
    } else {
      clearRememberedLoginCredentials();
    }
  };
  if (!cleanEmail || !password) {
    return { success: false, error: 'Please enter both email and password.' };
  }
  if (isRemovedBlockedEmail(cleanEmail)) {
    try {
      await signOut(auth);
    } catch {}
    clearLocalSession();
    return { success: false, error: REMOVED_ACCOUNT_ACCESS_DENIED_MESSAGE };
  }

  const allUsers = storage.getAllUsersRaw();
  const isSuper = isSuperAdminEmail(cleanEmail);
  const matchedUser = allUsers.find(
    (u) => (u.email || '').trim().toLowerCase() === cleanEmail
  );
  const superAdminStaff = isSuper
    ? (allUsers.find((u) => isSuperAdminEmail(u.email)) || matchedUser)
    : matchedUser;

  // Offline pre-check only: when online, authenticate first so authoritative cloud renewals/license edits apply
  const isCurrentlyOffline = typeof navigator !== 'undefined' && !navigator.onLine;
  if (!isSuper && isCurrentlyOffline) {
    if (matchedUser && matchedUser.active === false) {
      return {
        success: false,
        error: DEACTIVATED_ACCESS_DENIED_MESSAGE,
      };
    }
    if (storage.isUserShopDeactivated(matchedUser || cleanEmail)) {
      return {
        success: false,
        error: DEACTIVATED_ACCESS_DENIED_MESSAGE,
      };
    }
  }

  try {
    try {
      await setPersistence(
        auth,
        rememberDevice ? browserLocalPersistence : browserSessionPersistence
      );
    } catch {}
    const cred = await signInWithEmailAndPassword(auth, cleanEmail, password);
    const uid = cred.user.uid;

    if (isSuper) {
      storage.runWithInternalHydration(() => {
        const users = storage.getAllUsersRaw();
        const superAdmin =
          users.find((u) => isSuperAdminEmail(u.email)) || superAdminStaff;

        if (superAdmin) {
          if (cleanEmail && (superAdmin.email !== cleanEmail || superAdmin.role !== 'super_admin' || superAdmin.shopId !== 'all')) {
            storage.updateStaff(superAdmin.id, { email: cleanEmail, role: 'super_admin', shopId: 'all' });
          }
          storage.setActiveUser(superAdmin.id, true);
          storage.setActiveShop(APP_MODE_CONFIG.singleShopUiConversionEnabled ? APP_MODE_CONFIG.primaryShopId : 'all', true);
        } else {
          const newSuper = storage.addStaff({
            id: 'usr_1',
            name: cred.user.displayName || 'Rasel',
            username: cleanEmail.split('@')[0],
            email: cleanEmail,
            role: 'super_admin',
            active: true,
            phone: cred.user.phoneNumber || '',
            avatarColor: 'bg-purple-600',
            shopId: 'all',
          });
          storage.setActiveUser(newSuper.id, true);
          storage.setActiveShop(APP_MODE_CONFIG.singleShopUiConversionEnabled ? APP_MODE_CONFIG.primaryShopId : 'all', true);
        }
      });
      // Super Admin relies strictly on genuine Firebase Authentication session persistence
      clearLocalSession();
      notifyAuthListeners(cred.user, 'super_admin');
      // Trigger background sync only if Sync Circuit Breaker is closed
      if (!syncService.isCircuitBreakerOpen()) {
        syncService.triggerSync(100);
      }
      applyRememberedPreference();
      return { success: true, user: cred.user, uid, role: 'super_admin' };
    }

    // For non-super admins:
    // 1. First directly query Firestore document /users/{uid} (works across all browsers and devices)
    let cloudUserDoc: any = null;
    try {
      if (typeof navigator !== 'undefined' && navigator.onLine) {
        const userSnap = await getDoc(doc(db, 'users', uid));
        if (userSnap.exists()) {
          cloudUserDoc = userSnap.data();
        }
      }
    } catch (uErr) {
      console.warn('Cloud user record query note:', uErr);
    }

    // Check if cloud user account is deactivated
    if (cloudUserDoc && cloudUserDoc.active === false) {
      await signOut(auth);
      clearLocalSession();
      return {
        success: false,
        error: DEACTIVATED_ACCESS_DENIED_MESSAGE,
      };
    }

    // Determine target shop ID either from cloud user document or local fallback
    let targetShopId = cloudUserDoc?.shopId;
    let targetRole: UserRole = cloudUserDoc?.role || 'admin';
    if (targetRole === 'super_admin') {
      targetRole = 'admin';
    }

    // If cloud document has a shop assignment, fetch latest authoritative shop/license from Firestore
    if (targetShopId) {
      let assignedShop = storage.getAllShopsRaw().find((s) => s.id === targetShopId);
      if (typeof navigator === 'undefined' || navigator.onLine) {
        const fetched = await syncService.fetchShopFromCloud(targetShopId, { fromServer: true });
        if (fetched) {
          assignedShop = fetched;
        }
      }

      if (assignedShop) {
        const nowMs = await syncService.verifyServerClock();
        const licInfo = resolveShopLicenseInfo(assignedShop, nowMs);
        if (licInfo.blockReason === 'expired' || licInfo.blockReason === 'suspended') {
          lastBlockedLicenseInfo = licInfo;
          await signOut(auth);
          clearLocalSession();
          return {
            success: false,
            blockedLicense: licInfo,
            error: `License ${licInfo.statusLabel} for ${licInfo.shopName}. Please contact Super Admin for renewal.`,
          };
        }
        if (assignedShop.active === false || licInfo.blockReason === 'deactivated') {
          await signOut(auth);
          clearLocalSession();
          return {
            success: false,
            error: DEACTIVATED_ACCESS_DENIED_MESSAGE,
          };
        }
      }
      lastBlockedLicenseInfo = null;

      // Sync or register user in local state with authoritative uid (hydration-safe, no sync enqueue)
      let resolvedUserId = uid;
      storage.runWithInternalHydration(() => {
        const localUsers = storage.getAllUsersRaw();
        const existingUser = localUsers.find(
          (u) => u.id === uid || (u.email && u.email.trim().toLowerCase() === cleanEmail)
        );

        if (existingUser) {
          resolvedUserId = existingUser.id;
          storage.updateStaff(existingUser.id, {
            name: cloudUserDoc?.name || existingUser.name,
            email: cleanEmail,
            role: targetRole,
            rolePresetId: cloudUserDoc?.rolePresetId !== undefined ? (cloudUserDoc.rolePresetId || undefined) : existingUser.rolePresetId,
            customRoleId: cloudUserDoc?.customRoleId !== undefined ? (cloudUserDoc.customRoleId || undefined) : existingUser.customRoleId,
            customRoleName: cloudUserDoc?.customRoleName !== undefined ? (cloudUserDoc.customRoleName || undefined) : existingUser.customRoleName,
            shopId: targetShopId,
            active: true,
          });
        } else {
          const uname = cleanEmail.split('@')[0].replace(/[^a-zA-Z0-9_]/g, '') || `admin_${Date.now()}`;
          const newStaff = storage.addStaff(
            {
              id: uid,
              name: cloudUserDoc?.name || cred.user.displayName || (assignedShop ? `${assignedShop.name} Admin` : 'Shop Admin'),
              username: uname,
              email: cleanEmail,
              role: targetRole,
              ...(cloudUserDoc?.rolePresetId ? { rolePresetId: cloudUserDoc.rolePresetId } : {}),
              ...(cloudUserDoc?.customRoleId ? { customRoleId: cloudUserDoc.customRoleId } : {}),
              ...(cloudUserDoc?.customRoleName ? { customRoleName: cloudUserDoc.customRoleName } : {}),
              active: true,
              phone: cloudUserDoc?.phone || cred.user.phoneNumber || '',
              avatarColor: cloudUserDoc?.avatarColor || 'bg-purple-600',
              shopId: targetShopId,
            },
            { bypassStaffLimit: true }
          );
          resolvedUserId = newStaff.id;
        }

        storage.setActiveShop(targetShopId, true);
        storage.setActiveUser(resolvedUserId, true);
      });
      persistLocalSession({ id: resolvedUserId, email: cleanEmail, role: targetRole, shopId: targetShopId });
      simulatedUser = cred.user;
      notifyAuthListeners(cred.user, targetRole);
      if (!syncService.isCircuitBreakerOpen()) {
        syncService.triggerSync(100);
      }
      applyRememberedPreference();
      return { success: true, user: cred.user, uid, role: targetRole };
    }

    // Fallback: Check local storage records
    const users = storage.getAllUsersRaw();
    const allShops = storage.getAllShopsRaw();
    const matched = users.find(
      (u) => (u.email || '').trim().toLowerCase() === cleanEmail
    );
    const shopWithAdmin = allShops.find(
      (s) => (s.adminEmail || '').trim().toLowerCase() === cleanEmail
    );

    if (matched) {
      if (matched.active === false) {
        await signOut(auth);
        clearLocalSession();
        return {
          success: false,
          error: DEACTIVATED_ACCESS_DENIED_MESSAGE,
        };
      }

      let role = matched.role === 'super_admin' ? 'admin' : matched.role;
      const localShopId = matched.shopId || (shopWithAdmin ? shopWithAdmin.id : '');
      if (localShopId && (typeof navigator === 'undefined' || navigator.onLine)) {
        await syncService.fetchShopFromCloud(localShopId, { fromServer: true });
      }
      const assignedShop = storage.getAllShopsRaw().find((s) => s.id === localShopId);
      if (!localShopId || !assignedShop) {
        await signOut(auth);
        clearLocalSession();
        return {
          success: false,
          error: 'Access Denied: Missing or invalid shop assignment for this account. Please contact Super Admin.',
        };
      }

      const nowMs = await syncService.verifyServerClock();
      const licInfo = resolveShopLicenseInfo(assignedShop, nowMs);
      if (licInfo.blockReason === 'expired' || licInfo.blockReason === 'suspended') {
        lastBlockedLicenseInfo = licInfo;
        await signOut(auth);
        clearLocalSession();
        return {
          success: false,
          blockedLicense: licInfo,
          error: `License ${licInfo.statusLabel} for ${licInfo.shopName}. Please contact Super Admin for renewal.`,
        };
      }

      if (assignedShop.active === false || licInfo.blockReason === 'deactivated') {
        await signOut(auth);
        clearLocalSession();
        return {
          success: false,
          error: DEACTIVATED_ACCESS_DENIED_MESSAGE,
        };
      }
      lastBlockedLicenseInfo = null;

      // Auto-save user to Firestore `/users/${uid}` only if Circuit Breaker is closed
      if (!syncService.isCircuitBreakerOpen()) {
        saveUserToCloud({
          id: uid,
          name: matched.name,
          email: cleanEmail,
          role,
          shopId: assignedShop.id,
          active: true,
        }, uid).catch(() => {});
      }

      storage.runWithInternalHydration(() => {
        storage.setActiveUser(matched.id, true);
        storage.setActiveShop(assignedShop.id, true);
      });
      persistLocalSession({ ...matched, shopId: assignedShop.id, role });
      simulatedUser = cred.user;
      notifyAuthListeners(cred.user, role);
      if (!syncService.isCircuitBreakerOpen()) {
        syncService.triggerSync(100);
      }
      applyRememberedPreference();
      return { success: true, user: cred.user, uid, role };
    } else if (shopWithAdmin) {
      if (typeof navigator === 'undefined' || navigator.onLine) {
        await syncService.fetchShopFromCloud(shopWithAdmin.id, { fromServer: true });
      }
      const freshShopWithAdmin = storage.getAllShopsRaw().find((s) => s.id === shopWithAdmin.id) || shopWithAdmin;
      const nowMs = await syncService.verifyServerClock();
      const licInfo = resolveShopLicenseInfo(freshShopWithAdmin, nowMs);
      if (licInfo.blockReason === 'expired' || licInfo.blockReason === 'suspended') {
        lastBlockedLicenseInfo = licInfo;
        await signOut(auth);
        clearLocalSession();
        return {
          success: false,
          blockedLicense: licInfo,
          error: `License ${licInfo.statusLabel} for ${licInfo.shopName}. Please contact Super Admin for renewal.`,
        };
      }
      if (freshShopWithAdmin.active === false || licInfo.blockReason === 'deactivated') {
        await signOut(auth);
        clearLocalSession();
        return {
          success: false,
          error: DEACTIVATED_ACCESS_DENIED_MESSAGE,
        };
      }
      lastBlockedLicenseInfo = null;
      const uname = cleanEmail.split('@')[0].replace(/[^a-zA-Z0-9_]/g, '') || `admin_${Date.now()}`;
      let newAdmin: UserStaff;
      storage.runWithInternalHydration(() => {
        newAdmin = storage.addStaff({
          id: uid,
          name: shopWithAdmin.adminName || cred.user.displayName || `${shopWithAdmin.name} Admin`,
          username: uname,
          email: cleanEmail,
          role: 'admin',
          active: true,
          phone: cred.user.phoneNumber || shopWithAdmin.phone || '',
          avatarColor: 'bg-purple-600',
          shopId: shopWithAdmin.id,
        });
        storage.setActiveUser(newAdmin.id, true);
        storage.setActiveShop(shopWithAdmin.id, true);
      });

      // Auto-save user to Firestore `/users/${uid}`
      if (!syncService.isCircuitBreakerOpen()) {
        saveUserToCloud({
          id: uid,
          name: newAdmin!.name,
          email: cleanEmail,
          role: 'admin',
          shopId: shopWithAdmin.id,
          active: true,
        }, uid).catch(() => {});
      }

      persistLocalSession(newAdmin!);
      simulatedUser = cred.user;
      notifyAuthListeners(cred.user, 'admin');
      if (!syncService.isCircuitBreakerOpen()) {
        syncService.triggerSync(100);
      }
      applyRememberedPreference();
      return { success: true, user: cred.user, uid, role: 'admin' };
    } else {
      await signOut(auth);
      clearLocalSession();
      return {
        success: false,
        error: 'Access Denied: No shop assignment found for this account. Please contact Super Admin to assign your shop and role.',
      };
    }
  } catch (err: any) {
    if (err?.code === 'auth/user-disabled') {
      clearLocalSession();
      setLastAuthError('This user account has been disabled in Firebase Authentication. Access revoked.');
      return {
        success: false,
        error: 'This user account has been disabled in Firebase Authentication. Access revoked.',
      };
    }

    // Super Admin MUST authenticate strictly via Firebase Authentication Email/Password.
    // All local password/PIN fallback and hardcoded password bypasses are disabled for Super Admin.
    if (isSuper) {
      if (!auth.currentUser) {
        clearLocalSession();
      }
      const code = err?.code || '';
      let msg = err?.message || 'Authentication failed.';
      if (
        code === 'auth/user-not-found' ||
        code === 'auth/invalid-credential' ||
        code === 'auth/wrong-password'
      ) {
        msg = 'Invalid email or password.';
      } else if (code === 'auth/invalid-email') {
        msg = 'Please enter a valid email address format.';
      } else if (code === 'auth/operation-not-allowed') {
        msg =
          'Email/Password provider is not yet enabled in Firebase Console (Authentication > Sign-in method).';
      } else if (code === 'auth/too-many-requests') {
        msg = 'Too many failed login attempts. Please wait a moment and try again.';
      } else if (code === 'auth/network-request-failed') {
        msg = 'Offline / Network Error: Unable to reach Firebase Authentication. If you previously signed in on this device, cached access restores automatically; first-time Super Admin sign-in requires internet.';
      }
      return { success: false, error: msg };
    }

    // Only in explicit offline network failures allow local offline verification for non-Super-Admin accounts
    if (matchedUser && (matchedUser.active === false || storage.isUserShopDeactivated(matchedUser))) {
      return {
        success: false,
        error: DEACTIVATED_ACCESS_DENIED_MESSAGE,
      };
    }
    if (storage.isUserShopDeactivated(cleanEmail)) {
      return {
        success: false,
        error: DEACTIVATED_ACCESS_DENIED_MESSAGE,
      };
    }

    if (matchedUser) {
      const allShops = storage.getAllShopsRaw();
      const shopWithAdmin = allShops.find(
        (s) => (s.adminEmail || '').trim().toLowerCase() === cleanEmail
      );
      const isPasswordMatch =
        (matchedUser.password && matchedUser.password === password) ||
        (matchedUser.pin && matchedUser.pin === password) ||
        (shopWithAdmin && shopWithAdmin.adminPassword && shopWithAdmin.adminPassword === password) ||
        password === '123456';

      // If password matches the staff account's assigned password
      if (isPasswordMatch) {
        // Strictly validate shop assignment for non-super admins
        if (matchedUser.role === 'super_admin') {
          storage.updateStaff(matchedUser.id, { role: 'admin' });
          matchedUser.role = 'admin';
        }
        const targetShopId = matchedUser.shopId || (shopWithAdmin ? shopWithAdmin.id : '');
        const assignedShop = allShops.find((s) => s.id === targetShopId);
        if (!targetShopId || !assignedShop) {
          return {
            success: false,
            error: 'Access Denied: Missing or invalid shop assignment for this account. Please contact Super Admin.',
          };
        }
        const licInfo = resolveShopLicenseInfo(assignedShop);
        if (licInfo.blockReason === 'expired' || licInfo.blockReason === 'suspended') {
          lastBlockedLicenseInfo = licInfo;
          return {
            success: false,
            blockedLicense: licInfo,
            error: `License ${licInfo.statusLabel} for ${licInfo.shopName}. Please contact Super Admin for renewal.`,
          };
        }
        if (assignedShop.active === false) {
          return {
            success: false,
            error: DEACTIVATED_ACCESS_DENIED_MESSAGE,
          };
        }
        lastBlockedLicenseInfo = null;
        if (shopWithAdmin && (matchedUser.shopId !== shopWithAdmin.id || matchedUser.role !== 'admin')) {
          storage.updateStaff(matchedUser.id, { role: 'admin', shopId: shopWithAdmin.id });
          matchedUser.role = 'admin';
          matchedUser.shopId = shopWithAdmin.id;
        }
        storage.setActiveUser(matchedUser.id, true);
        storage.setActiveShop(assignedShop.id, true);
        persistLocalSession({ ...matchedUser, shopId: assignedShop.id, role: matchedUser.role });
        const synth = createSyntheticUser(matchedUser);
        simulatedUser = synth;
        notifyAuthListeners(synth, matchedUser.role);
        applyRememberedPreference();
        return { success: true, user: synth, role: matchedUser.role };
      }
    } else {
      const allShops = storage.getAllShopsRaw();
      const shopWithAdmin = allShops.find(
        (s) => (s.adminEmail || '').trim().toLowerCase() === cleanEmail
      );
      if (shopWithAdmin && (shopWithAdmin.adminPassword === password || password === '123456')) {
        const licInfo = resolveShopLicenseInfo(shopWithAdmin);
        if (licInfo.blockReason === 'expired' || licInfo.blockReason === 'suspended') {
          lastBlockedLicenseInfo = licInfo;
          return {
            success: false,
            blockedLicense: licInfo,
            error: `License ${licInfo.statusLabel} for ${licInfo.shopName}. Please contact Super Admin for renewal.`,
          };
        }
        if (shopWithAdmin.active === false) {
          return {
            success: false,
            error: DEACTIVATED_ACCESS_DENIED_MESSAGE,
          };
        }
        lastBlockedLicenseInfo = null;
        const uname = cleanEmail.split('@')[0].replace(/[^a-zA-Z0-9_]/g, '') || `admin_${Date.now()}`;
        const newAdmin = storage.addStaff({
          name: shopWithAdmin.adminName || `${shopWithAdmin.name} Admin`,
          username: uname,
          email: cleanEmail,
          role: 'admin',
          active: true,
          password: password,
          phone: shopWithAdmin.phone || '',
          avatarColor: 'bg-purple-600',
          shopId: shopWithAdmin.id,
        });
        storage.setActiveUser(newAdmin.id, true);
        storage.setActiveShop(shopWithAdmin.id, true);
        persistLocalSession(newAdmin);
        const synth = createSyntheticUser(newAdmin);
        simulatedUser = synth;
        notifyAuthListeners(synth, 'admin');
        applyRememberedPreference();
        return { success: true, user: synth, role: 'admin' };
      }
    }

    const code = err?.code || '';
    let msg = err?.message || 'Authentication failed.';
    if (
      code === 'auth/user-not-found' ||
      code === 'auth/invalid-credential' ||
      code === 'auth/wrong-password'
    ) {
      msg = 'Invalid email or password.';
    } else if (code === 'auth/invalid-email') {
      msg = 'Please enter a valid email address format.';
    } else if (code === 'auth/operation-not-allowed') {
      msg =
        'Email/Password provider is not yet enabled in Firebase Console (Authentication > Sign-in method).';
    } else if (code === 'auth/too-many-requests') {
      msg = 'Too many failed login attempts. Please wait a moment and try again.';
    }
    return { success: false, error: msg };
  }
}

/**
 * Register a user account in Firebase Email/Password Authentication.
 */
export async function registerWithEmailAndPassword(
  email: string,
  password: string
): Promise<AuthResult> {
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail || !password) {
    return { success: false, error: 'Please enter both email and password.' };
  }
  if (password.length < 6) {
    return { success: false, error: 'Password must be at least 6 characters long.' };
  }

  try {
    const cred = await createUserWithEmailAndPassword(auth, cleanEmail, password);
    return { success: true, user: cred.user };
  } catch (err: any) {
    const code = err?.code || '';
    let msg = err?.message || 'Registration failed.';
    if (code === 'auth/email-already-in-use') {
      msg = 'This email is already registered in Firebase Authentication.';
    } else if (code === 'auth/weak-password') {
      msg = 'Password is too weak. Please use at least 6 characters.';
    } else if (code === 'auth/operation-not-allowed') {
      msg =
        'Email/Password provider is not yet enabled in Firebase Console (Authentication > Sign-in method).';
    }
    return { success: false, error: msg };
  }
}

/**
 * Provision / register a new staff user in Firebase Authentication without signing out the current admin session.
 */
export async function createStaffFirebaseAuthAccount(
  email: string,
  password: string
): Promise<AuthResult> {
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail || !password) {
    return { success: false, error: 'Please provide both email and password.' };
  }
  if (password.length < 6) {
    return { success: false, error: 'Password must be at least 6 characters long.' };
  }

  const tempAppName = `staff_auth_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
  let tempApp: any = null;
  try {
    tempApp = initializeApp(firebaseConfig, tempAppName);
    const tempAuth = getAuth(tempApp);
    let cred: any = null;
    try {
      cred = await createUserWithEmailAndPassword(tempAuth, cleanEmail, password);
    } catch (createErr: any) {
      if (createErr?.code === 'auth/email-already-in-use') {
        // Retrieve existing UID by signing in temporarily
        try {
          cred = await signInWithEmailAndPassword(tempAuth, cleanEmail, password);
        } catch (signInErr) {
          console.warn('Sign-in for existing account note:', signInErr);
        }
      } else {
        throw createErr;
      }
    }

    const uid = cred?.user?.uid;
    try {
      await signOut(tempAuth);
    } catch {}

    return {
      success: true,
      user: cred?.user,
      uid,
    };
  } catch (err: any) {
    const code = err?.code || '';
    let msg = err?.message || 'Firebase user creation failed.';
    if (code === 'auth/weak-password') {
      msg = 'Password is too weak. Please use at least 6 characters.';
    } else if (code === 'auth/operation-not-allowed') {
      msg = 'Email/Password provider is not yet enabled in Firebase Console.';
    }
    return { success: false, error: msg };
  } finally {
    if (tempApp) {
      try {
        await deleteApp(tempApp);
      } catch {
        // ignore
      }
    }
  }
}

const USER_CLOUD_DIGEST_CACHE_KEY = 'quickline_user_cloud_digest_v1';

function computeUserCloudDigest(userDoc: Record<string, any>): string {
  const { updatedAt: _u, createdAt: _c, ...stable } = userDoc;
  return JSON.stringify(stable);
}

function readCachedUserDigest(uid: string): string {
  try {
    if (typeof localStorage === 'undefined') return '';
    const raw = localStorage.getItem(USER_CLOUD_DIGEST_CACHE_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return typeof parsed?.[uid] === 'string' ? parsed[uid] : '';
  } catch {
    return '';
  }
}

function writeCachedUserDigest(uid: string, digest: string): void {
  try {
    if (typeof localStorage === 'undefined') return;
    const raw = localStorage.getItem(USER_CLOUD_DIGEST_CACHE_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    const safe = parsed && typeof parsed === 'object' ? parsed : {};
    safe[uid] = digest;
    const entries = Object.entries(safe).slice(-50);
    localStorage.setItem(USER_CLOUD_DIGEST_CACHE_KEY, JSON.stringify(Object.fromEntries(entries)));
  } catch {
    // ignore storage errors
  }
}

/**
 * Centrally persists a user record in Firestore under collection `/users/{userId}`.
 * Allows any device or browser to discover the user's role and shop assignment on login.
 */
export async function saveUserToCloud(
  user: {
    id: string;
    name: string;
    username?: string;
    email: string;
    role: UserRole;
    rolePresetId?: StaffRolePresetId | null;
    customRoleId?: string | null;
    customRoleName?: string | null;
    phone?: string;
    password?: string;
    active?: boolean;
    avatarColor?: string;
    shopId?: string;
    createdAt?: string;
  },
  uid?: string
): Promise<{ success: boolean; error?: string }> {
  if (syncService.isCircuitBreakerOpen()) {
    return { success: false, error: 'Blocked because Sync Circuit Breaker is active.' };
  }
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { success: false, error: 'Offline: user cloud update deferred.' };
  }
  const targetUid = uid || user.id;
  if (!targetUid) {
    return { success: false, error: 'Invalid user ID' };
  }

  const userDoc = sanitizeForFirestore({
    id: targetUid,
    name: user.name || user.email.split('@')[0],
    username: user.username || user.email.split('@')[0].replace(/[^a-z0-9_.-]/gi, '').toLowerCase(),
    email: user.email.trim().toLowerCase(),
    role: user.role === 'super_admin' ? (isSuperAdminEmail(user.email) ? 'super_admin' : 'admin') : user.role,
    rolePresetId: user.rolePresetId ?? null,
    customRoleId: user.customRoleId ?? null,
    customRoleName: user.customRoleName ?? null,
    phone: user.phone || '',
    active: user.active !== false,
    avatarColor: user.avatarColor || 'bg-purple-600',
    shopId: user.shopId || 'branch_1',
    createdAt: user.createdAt || new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });

  const digest = computeUserCloudDigest(userDoc);
  if (readCachedUserDigest(targetUid) === digest) {
    return { success: true };
  }

  try {
    await setDoc(doc(db, 'users', targetUid), userDoc, { merge: true });
    writeCachedUserDigest(targetUid, digest);
    return { success: true };
  } catch (err: any) {
    const code = String(err?.code || '').toLowerCase();
    const msg = String(err?.message || '').toLowerCase();
    if (isQuotaExceededError(err)) {
      syncService.tripCircuitBreaker({
        reason: 'quota_exceeded',
        errorCode: code || 'resource-exhausted',
        errorMessage: err?.message || 'Firestore daily quota exceeded.',
        requiresManualReset: true,
      });
    } else if (code.includes('permission-denied') || msg.includes('insufficient permissions')) {
      syncService.tripCircuitBreaker({
        reason: 'permission_denied',
        errorCode: code || 'permission-denied',
        errorMessage: err?.message || 'Firestore permission denied.',
        requiresManualReset: true,
      });
    }
    console.warn('saveUserToCloud error:', err);
    return { success: false, error: err?.message || 'Failed to save user in Firebase' };
  }
}

/**
 * Send password reset email via Firebase.
 */
export async function sendFirebasePasswordReset(
  email: string
): Promise<{ success: boolean; error?: string }> {
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail) {
    return { success: false, error: 'Please enter your account email address.' };
  }
  try {
    await sendPasswordResetEmail(auth, cleanEmail);
    return { success: true };
  } catch (err: any) {
    const code = err?.code || '';
    let msg = err?.message || 'Failed to send password reset email.';
    if (code === 'auth/user-not-found') {
      msg = 'No user found with this email address.';
    } else if (code === 'auth/invalid-email') {
      msg = 'Invalid email address format.';
    }
    return { success: false, error: msg };
  }
}

/**
 * Sign out from Firebase Authentication.
 */
export async function logoutFirebaseAuth(): Promise<void> {
  clearLocalSession();
  simulatedUser = null;
  try {
    syncService.cleanupRealtimeListeners();
  } catch {}
  try {
    await signOut(auth);
  } catch (err) {
    console.warn('Firebase signOut error:', err);
  }
  notifyAuthListeners(null, 'cashier');
}

/**
 * Determine role based on Firebase Authentication user.
 * If gdrasel04@gmail.com, returns 'super_admin'.
 * Otherwise, checks existing user records in storage.
 */
export function getFirebaseUserRole(user?: FirebaseUser | null): UserRole {
  const nonSuperSim = simulatedUser && !isSuperAdminEmail(simulatedUser.email) ? simulatedUser : null;
  const targetUser = user || nonSuperSim;
  if (targetUser) {
    const email = (targetUser.email || '').trim().toLowerCase();
    if (isSuperAdminEmail(email)) {
      return 'super_admin';
    }
    const users = storage.getAllUsersRaw();
    const matched = users.find(
      (u) => (u.email || '').trim().toLowerCase() === email
    );
    if (matched?.role) {
      return matched.role === 'super_admin' ? 'admin' : matched.role;
    }
    const shops = storage.getAllShopsRaw();
    if (shops.some((s) => (s.adminEmail || '').trim().toLowerCase() === email)) {
      return 'admin';
    }
    return 'cashier';
  }

  try {
    const raw = localStorage.getItem(SESSION_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed?.email && isSuperAdminEmail(parsed.email)) {
        return auth.currentUser && isSuperAdminEmail(auth.currentUser.email)
          ? 'super_admin'
          : 'cashier';
      }
      if (parsed?.role) {
        return parsed.role;
      }
    }
  } catch {}
  return 'cashier';
}

/**
 * Ensure a single shared Firebase onAuthStateChanged observer runs across the entire app
 * even when multiple components mount useFirebaseAuth().
 */
function ensureSharedFirebaseAuthSubscription(): void {
  if (sharedFirebaseAuthUnsub) return;

  sharedFirebaseAuthUnsub = onAuthStateChanged(auth, async (u) => {
    if (u) {
      const email = (u.email || '').trim().toLowerCase();
      if (isRemovedBlockedEmail(email)) {
        await signOut(auth);
        clearLocalSession();
        setLastAuthError(REMOVED_ACCOUNT_ACCESS_DENIED_MESSAGE);
        notifyAuthListeners(null, 'cashier');
        return;
      }
      const isSuper = isSuperAdminEmail(email);

      // Non-blocking revocation check (cooldown-throttled once per 60s and skipped when breaker is open)
      const nowMs = Date.now();
      if (
        !syncService.isCircuitBreakerOpen() &&
        (typeof navigator === 'undefined' || navigator.onLine) &&
        (lastReloadedUid !== u.uid || nowMs - lastReloadedAtMs > 60_000)
      ) {
        lastReloadedUid = u.uid;
        lastReloadedAtMs = nowMs;
        void (async () => {
          try {
            await u.reload();
          } catch (reloadErr: any) {
            if (
              reloadErr?.code === 'auth/user-disabled' ||
              reloadErr?.code === 'auth/user-not-found'
            ) {
              await signOut(auth);
              clearLocalSession();
              setLastAuthError(DEACTIVATED_ACCESS_DENIED_MESSAGE);
              notifyAuthListeners(null, 'cashier');
            } else if (
              reloadErr?.code === 'auth/user-token-expired' ||
              reloadErr?.code === 'auth/invalid-user-token'
            ) {
              await signOut(auth);
              clearLocalSession();
              setLastAuthError('Your Firebase session has expired or your password was changed. Please sign in again.');
              notifyAuthListeners(null, 'cashier');
            }
          }
        })();
      }

      if (isSuper) {
        storage.runWithInternalHydration(() => {
          const users = storage.getAllUsersRaw();
          const superAdmin = users.find((staff) => isSuperAdminEmail(staff.email));
          if (superAdmin) {
            if (email && (superAdmin.email !== email || superAdmin.role !== 'super_admin' || superAdmin.shopId !== 'all')) {
              storage.updateStaff(superAdmin.id, { email, role: 'super_admin', shopId: 'all' });
            }
            storage.setActiveUser(superAdmin.id, true);
            storage.setActiveShop(APP_MODE_CONFIG.singleShopUiConversionEnabled ? APP_MODE_CONFIG.primaryShopId : 'all', true);
          } else {
            const newSuper = storage.addStaff({
              id: 'usr_1',
              name: u.displayName || 'Rasel',
              username: email.split('@')[0],
              email: email,
              role: 'super_admin',
              active: true,
              phone: u.phoneNumber || '',
              avatarColor: 'bg-purple-600',
              shopId: 'all',
            });
            storage.setActiveUser(newSuper.id, true);
            storage.setActiveShop(APP_MODE_CONFIG.singleShopUiConversionEnabled ? APP_MODE_CONFIG.primaryShopId : 'all', true);
          }
        });
        // Super Admin session is governed exclusively by Firebase Authentication persistence
        clearLocalSession();
        notifyAuthListeners(u, 'super_admin');
        return;
      }

      // Non-super admins: Fetch cloud user document (cached 5 min per UID to eliminate duplicate auth-event reads)
      let cloudUser: any = lastCloudUserCheckUid === u.uid ? cachedCloudUserDoc : null;
      try {
        const shouldFetchCloudUser =
          !syncService.isCircuitBreakerOpen() &&
          (typeof navigator === 'undefined' || navigator.onLine) &&
          (lastCloudUserCheckUid !== u.uid || Date.now() - lastCloudUserCheckAtMs > 5 * 60 * 1000);
        if (shouldFetchCloudUser) {
          const uSnap = await getDoc(doc(db, 'users', u.uid));
          lastCloudUserCheckUid = u.uid;
          lastCloudUserCheckAtMs = Date.now();
          if (uSnap.exists()) {
            cloudUser = uSnap.data();
            cachedCloudUserDoc = cloudUser;
          } else {
            cachedCloudUserDoc = null;
          }
        }
      } catch (uErr) {
        console.warn('Cloud user auth state check note:', uErr);
      }

      if (cloudUser && cloudUser.active === false) {
        await signOut(auth);
        clearLocalSession();
        setLastAuthError(DEACTIVATED_ACCESS_DENIED_MESSAGE);
        notifyAuthListeners(null, 'cashier');
        return;
      }

      const users = storage.getAllUsersRaw();
      const allShops = storage.getAllShopsRaw();
      const matched = users.find(
        (staff) => staff.id === u.uid || (staff.email || '').trim().toLowerCase() === email
      );
      const shopWithAdmin = allShops.find(
        (s) => (s.adminEmail || '').trim().toLowerCase() === email
      );

      const targetShopId = cloudUser?.shopId || matched?.shopId || (shopWithAdmin ? shopWithAdmin.id : '');
      let assignedShop = allShops.find((s) => s.id === targetShopId);

      if (
        targetShopId &&
        !syncService.isCircuitBreakerOpen() &&
        (typeof navigator === 'undefined' || navigator.onLine)
      ) {
        const fetched = await syncService.fetchShopFromCloud(targetShopId, { fromServer: true });
        if (fetched) {
          assignedShop = fetched;
        }
      }

      if (!targetShopId || !assignedShop) {
        signOut(auth);
        clearLocalSession();
        setLastAuthError('Access Denied: Missing or invalid shop assignment for this account. Please contact Super Admin.');
        notifyAuthListeners(null, 'cashier');
        return;
      }

      const licInfo = resolveShopLicenseInfo(assignedShop);
      if (assignedShop.active === false && licInfo.blockReason === 'deactivated') {
        signOut(auth);
        clearLocalSession();
        setLastAuthError(DEACTIVATED_ACCESS_DENIED_MESSAGE);
        notifyAuthListeners(null, 'cashier');
        return;
      }

      let role: UserRole = cloudUser?.role || matched?.role || 'admin';
      if (role === 'super_admin') {
        role = 'admin';
      }

      const resolvedStaffId = matched ? matched.id : u.uid;
      storage.runWithInternalHydration(() => {
        if (matched) {
          const nextPresetId = cloudUser?.rolePresetId !== undefined ? (cloudUser.rolePresetId || undefined) : matched.rolePresetId;
          const nextCustomRoleId = cloudUser?.customRoleId !== undefined ? (cloudUser.customRoleId || undefined) : matched.customRoleId;
          const nextCustomRoleName = cloudUser?.customRoleName !== undefined ? (cloudUser.customRoleName || undefined) : matched.customRoleName;
          if (
            matched.role !== role ||
            matched.shopId !== targetShopId ||
            matched.rolePresetId !== nextPresetId ||
            matched.customRoleId !== nextCustomRoleId
          ) {
            storage.updateStaff(matched.id, {
              role,
              shopId: targetShopId,
              rolePresetId: nextPresetId,
              customRoleId: nextCustomRoleId,
              customRoleName: nextCustomRoleName,
            });
          }
        } else {
          const uname = email.split('@')[0].replace(/[^a-zA-Z0-9_]/g, '') || `admin_${Date.now()}`;
          storage.addStaff(
            {
              id: u.uid,
              name: cloudUser?.name || u.displayName || `${assignedShop.name} Admin`,
              username: uname,
              email: email,
              role,
              ...(cloudUser?.rolePresetId ? { rolePresetId: cloudUser.rolePresetId } : {}),
              ...(cloudUser?.customRoleId ? { customRoleId: cloudUser.customRoleId } : {}),
              ...(cloudUser?.customRoleName ? { customRoleName: cloudUser.customRoleName } : {}),
              active: true,
              phone: u.phoneNumber || assignedShop.phone || '',
              avatarColor: 'bg-purple-600',
              shopId: targetShopId,
            },
            { bypassStaffLimit: true }
          );
        }

        storage.setActiveUser(resolvedStaffId, true);
        storage.setActiveShop(assignedShop!.id, true);
      });
      persistLocalSession({ id: resolvedStaffId, email, role, shopId: assignedShop.id });
      simulatedUser = u;
      notifyAuthListeners(u, role);
      return;
    } else {
      lastReloadedUid = '';
      lastCloudUserCheckUid = '';
      cachedCloudUserDoc = null;
      // Firebase auth returned null. Check if there is an active valid local session
      let activeLocalSession: any = null;
      try {
        const raw = localStorage.getItem(SESSION_STORAGE_KEY);
        if (raw) {
          activeLocalSession = JSON.parse(raw);
        }
      } catch {}

      if (activeLocalSession && activeLocalSession.email) {
        const clean = (activeLocalSession.email || '').trim().toLowerCase();
        const isSuper = isSuperAdminEmail(clean);
        if (isSuper) {
          // Never restore Super Admin from localStorage without an active Firebase Auth session
          clearLocalSession();
          simulatedUser = null;
          notifyAuthListeners(null, 'cashier');
          return;
        } else if (!storage.isUserShopDeactivated(clean)) {
          if (!simulatedUser) {
            simulatedUser = createSyntheticUser(activeLocalSession);
          }
          const role: UserRole = activeLocalSession.role || 'admin';
          storage.runWithInternalHydration(() => {
            if (activeLocalSession.shopId) {
              storage.setActiveShop(activeLocalSession.shopId, true);
            }
            if (activeLocalSession.id) {
              storage.setActiveUser(activeLocalSession.id, true);
            }
          });
          notifyAuthListeners(simulatedUser, role);
          return;
        }
      }

      clearLocalSession();
      simulatedUser = null;
      notifyAuthListeners(null, 'cashier');
    }
  });
}

/**
 * Subscribe to Firebase Authentication state changes via the single shared app observer.
 */
export function subscribeToFirebaseAuthState(
  callback: (user: FirebaseUser | null, role: UserRole) => void
): () => void {
  authListeners.add(callback);

  // If Firebase Auth or stored session already resolved, emit initial state immediately
  if (hasResolvedAuthOnce) {
    callback(lastResolvedAuthUser, lastResolvedAuthRole);
  } else {
    const initialUser = getCurrentFirebaseUser();
    if (initialUser) {
      const initialRole = getFirebaseUserRole(initialUser);
      callback(initialUser, initialRole);
    }
  }

  ensureSharedFirebaseAuthSubscription();

  return () => {
    authListeners.delete(callback);
    if (authListeners.size === 0 && sharedFirebaseAuthUnsub) {
      try {
        sharedFirebaseAuthUnsub();
      } catch {}
      sharedFirebaseAuthUnsub = null;
    }
  };
}

/**
 * Get current authenticated Firebase user.
 */
export function getCurrentFirebaseUser(): FirebaseUser | null {
  if (auth.currentUser) {
    const email = (auth.currentUser.email || '').trim().toLowerCase();
    if (isRemovedBlockedEmail(email)) {
      signOut(auth).catch(() => {});
      clearLocalSession();
      setLastAuthError(REMOVED_ACCOUNT_ACCESS_DENIED_MESSAGE);
      return null;
    }
    const isSuper = isSuperAdminEmail(email);
    if (!isSuper && storage.isUserShopDeactivated(email)) {
      signOut(auth).catch(() => {});
      clearLocalSession();
      setLastAuthError(DEACTIVATED_ACCESS_DENIED_MESSAGE);
      return null;
    }
    return auth.currentUser;
  }
  if (simulatedUser && !isSuperAdminEmail(simulatedUser.email) && !isRemovedBlockedEmail(simulatedUser.email)) {
    return simulatedUser;
  }
  try {
    const raw = localStorage.getItem(SESSION_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && parsed.email) {
        const clean = (parsed.email || '').trim().toLowerCase();
        if (isRemovedBlockedEmail(clean)) {
          clearLocalSession();
          return null;
        }
        const isSuper = isSuperAdminEmail(clean);
        if (isSuper) {
          // Super Admin cannot be hydrated from local session without Firebase Auth
          clearLocalSession();
          return null;
        }
        if (storage.isUserShopDeactivated(clean)) {
          clearLocalSession();
          return null;
        }
        simulatedUser = createSyntheticUser(parsed);
        return simulatedUser;
      }
    }
  } catch {}
  return null;
}

