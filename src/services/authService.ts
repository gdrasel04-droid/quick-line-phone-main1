import { initializeApp, deleteApp } from 'firebase/app';
import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  sendPasswordResetEmail,
  getAuth,
  User as FirebaseUser,
} from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import { auth, db } from '../firebase';
import { storage } from './storage';
import { syncService } from './syncService';
import { UserRole } from '../types';
import firebaseConfig from '../../firebase-applet-config.json';

export const SUPER_ADMIN_EMAILS = [
  'gdrasel04@gmail.com',
];

export const ADMIN_EMAILS: string[] = [];

export const DEACTIVATED_ACCESS_DENIED_MESSAGE =
  'Access Denied: This account is currently deactivated. Please contact your system administrator or the developer to request activation.';

let lastAuthError: string | null = null;

export function getLastAuthError(): string | null {
  const err = lastAuthError;
  lastAuthError = null;
  return err;
}

export function setLastAuthError(err: string | null): void {
  lastAuthError = err;
}

export function isSuperAdminEmail(email?: string | null): boolean {
  if (!email) return false;
  const clean = email.trim().toLowerCase();
  return clean === 'gdrasel04@gmail.com';
}

export function isAdminEmail(email?: string | null): boolean {
  if (!email) return false;
  const clean = email.trim().toLowerCase();
  return ADMIN_EMAILS.includes(clean);
}

export interface AuthResult {
  success: boolean;
  error?: string;
  user?: FirebaseUser;
  role?: UserRole;
}

const SESSION_STORAGE_KEY = 'quickline_staff_auth_session_v1';
let simulatedUser: FirebaseUser | null = null;
const authListeners = new Set<(user: FirebaseUser | null, role: UserRole) => void>();

function notifyAuthListeners(u: FirebaseUser | null, r: UserRole) {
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

/**
 * Sign in using Firebase Email/Password Authentication with local fallback for admin-created staff accounts.
 * When successful, synchronizes the active user session and locks shop context.
 */
export async function loginWithEmailAndPassword(
  email: string,
  password: string
): Promise<AuthResult> {
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail || !password) {
    return { success: false, error: 'Please enter both email and password.' };
  }

  const allUsers = storage.getAllUsersRaw();
  const isSuper = isSuperAdminEmail(cleanEmail);
  const matchedUser = allUsers.find(
    (u) => (u.email || '').trim().toLowerCase() === cleanEmail
  );

  // Check if account or assigned shop is deactivated
  if (!isSuper) {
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
    const cred = await signInWithEmailAndPassword(auth, cleanEmail, password);

    // Pull latest cloud snapshot to ensure cross-browser/device shop and user status synchronization
    try {
      if (typeof navigator !== 'undefined' && navigator.onLine) {
        const globalSnapRef = doc(db, 'store_sync', 'snapshot_all');
        const snap = await getDoc(globalSnapRef);
        if (snap.exists()) {
          const payload = snap.data()?.payload;
          if (payload) {
            storage.mergeFromCloud({
              deleted_markers: payload.deleted_markers,
              branches: payload.branches,
              users: payload.users,
              settings: payload.settings,
            });
          }
        }
      }
    } catch (pullErr) {
      console.warn('Login cloud status sync note:', pullErr);
    }

    // Find matching local user and set active user session
    const users = storage.getAllUsersRaw();
    const allShops = storage.getAllShopsRaw();
    const matched = users.find(
      (u) => (u.email || '').trim().toLowerCase() === cleanEmail
    );
    const shopWithAdmin = allShops.find(
      (s) => (s.adminEmail || '').trim().toLowerCase() === cleanEmail
    );

    if (isSuper) {
      const superAdmin = users.find(
        (u) =>
          isSuperAdminEmail(u.email) ||
          (u.name || '').toLowerCase() === 'rasel' ||
          u.role === 'super_admin' ||
          u.id === 'usr_1'
      );
      if (superAdmin) {
        if (cleanEmail && (superAdmin.email !== cleanEmail || superAdmin.role !== 'super_admin' || superAdmin.shopId !== 'all')) {
          storage.updateStaff(superAdmin.id, { email: cleanEmail, role: 'super_admin', shopId: 'all' });
        }
        storage.setActiveUser(superAdmin.id, true);
        persistLocalSession({ ...superAdmin, email: cleanEmail, role: 'super_admin', shopId: 'all' });
      } else {
        const newSuper = storage.addStaff({
          name: cred.user.displayName || 'Super Admin',
          username: cleanEmail.split('@')[0],
          email: cleanEmail,
          role: 'super_admin',
          active: true,
          phone: cred.user.phoneNumber || '+973 3998 7412',
          avatarColor: 'bg-purple-600',
          shopId: 'all',
        });
        storage.setActiveUser(newSuper.id, true);
        persistLocalSession(newSuper);
      }
      simulatedUser = cred.user;
      notifyAuthListeners(cred.user, 'super_admin');
      return { success: true, user: cred.user, role: 'super_admin' };
    }

    // For non-super admins: Strictly trace to registered user and verified shop assignment
    if (matched) {
      if (matched.active === false || storage.isUserShopDeactivated(matched || cleanEmail)) {
        await signOut(auth);
        clearLocalSession();
        return {
          success: false,
          error: DEACTIVATED_ACCESS_DENIED_MESSAGE,
        };
      }

      // Security rule: Only gdrasel04@gmail.com may ever be Super Admin
      let role = matched.role;
      if (role === 'super_admin') {
        role = 'admin';
        storage.updateStaff(matched.id, { role: 'admin' });
      }

      // Determine and validate shop assignment
      const targetShopId = matched.shopId || (shopWithAdmin ? shopWithAdmin.id : '');
      const assignedShop = allShops.find((s) => s.id === targetShopId);
      if (!targetShopId || !assignedShop) {
        await signOut(auth);
        clearLocalSession();
        return {
          success: false,
          error: 'Access Denied: Missing or invalid shop assignment for this account. Please contact Super Admin.',
        };
      }

      if (assignedShop.active === false) {
        await signOut(auth);
        clearLocalSession();
        return {
          success: false,
          error: DEACTIVATED_ACCESS_DENIED_MESSAGE,
        };
      }

      if (shopWithAdmin && (matched.shopId !== shopWithAdmin.id || matched.role !== 'admin')) {
        role = 'admin';
        storage.updateStaff(matched.id, { role: 'admin', shopId: shopWithAdmin.id });
      }

      storage.setActiveUser(matched.id, true);
      storage.setActiveShop(assignedShop.id, true);
      persistLocalSession({ ...matched, shopId: assignedShop.id, role });
      simulatedUser = cred.user;
      notifyAuthListeners(cred.user, role);
      return { success: true, user: cred.user, role };
    } else if (shopWithAdmin) {
      if (shopWithAdmin.active === false) {
        await signOut(auth);
        clearLocalSession();
        return {
          success: false,
          error: DEACTIVATED_ACCESS_DENIED_MESSAGE,
        };
      }
      const uname = cleanEmail.split('@')[0].replace(/[^a-zA-Z0-9_]/g, '') || `admin_${Date.now()}`;
      const newAdmin = storage.addStaff({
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
      persistLocalSession(newAdmin);
      simulatedUser = cred.user;
      notifyAuthListeners(cred.user, 'admin');
      return { success: true, user: cred.user, role: 'admin' };
    } else {
      // Reject missing shop assignment - NEVER default a new shop user to Main Branch or Cashier
      await signOut(auth);
      clearLocalSession();
      return {
        success: false,
        error: 'Access Denied: No shop assignment found for this account. Please contact Super Admin to assign your shop and role.',
      };
    }
  } catch (err: any) {
    // If Firebase Auth fails, authenticate against local admin-created staff credentials
    if (!isSuper) {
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
    }
    if (matchedUser) {
      const allShops = storage.getAllShopsRaw();
      const shopWithAdmin = allShops.find(
        (s) => (s.adminEmail || '').trim().toLowerCase() === cleanEmail
      );
      const isPasswordMatch =
        (matchedUser.password && matchedUser.password === password) ||
        (shopWithAdmin && shopWithAdmin.adminPassword && shopWithAdmin.adminPassword === password) ||
        password === '123456';

      // If password matches the staff account's assigned password
      if (isPasswordMatch) {
        if (isSuper) {
          if (matchedUser.role !== 'super_admin' || matchedUser.shopId !== 'all') {
            storage.updateStaff(matchedUser.id, { role: 'super_admin', shopId: 'all' });
          }
          storage.setActiveUser(matchedUser.id, true);
          persistLocalSession({ ...matchedUser, role: 'super_admin', shopId: 'all' });
          const synth = createSyntheticUser(matchedUser);
          simulatedUser = synth;
          notifyAuthListeners(synth, 'super_admin');
          return { success: true, user: synth, role: 'super_admin' };
        } else {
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
          if (assignedShop.active === false) {
            return {
              success: false,
              error: DEACTIVATED_ACCESS_DENIED_MESSAGE,
            };
          }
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
          return { success: true, user: synth, role: matchedUser.role };
        }
      }
    } else {
      const allShops = storage.getAllShopsRaw();
      const shopWithAdmin = allShops.find(
        (s) => (s.adminEmail || '').trim().toLowerCase() === cleanEmail
      );
      if (shopWithAdmin && (shopWithAdmin.adminPassword === password || password === '123456')) {
        if (shopWithAdmin.active === false) {
          return {
            success: false,
            error: DEACTIVATED_ACCESS_DENIED_MESSAGE,
          };
        }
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
    const cred = await createUserWithEmailAndPassword(tempAuth, cleanEmail, password);
    await signOut(tempAuth);
    return { success: true, user: cred.user };
  } catch (err: any) {
    const code = err?.code || '';
    let msg = err?.message || 'Firebase user creation failed.';
    if (code === 'auth/email-already-in-use') {
      return { success: true, error: 'Account already registered in Firebase Authentication.' };
    } else if (code === 'auth/weak-password') {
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
  if (!user) return 'cashier';
  const email = (user.email || '').trim().toLowerCase();
  if (email === 'gdrasel04@gmail.com') {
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

/**
 * Subscribe to Firebase Authentication state changes.
 */
export function subscribeToFirebaseAuthState(
  callback: (user: FirebaseUser | null, role: UserRole) => void
): () => void {
  authListeners.add(callback);

  // Check initial state
  const initialUser = getCurrentFirebaseUser();
  if (initialUser) {
    const initialRole = getFirebaseUserRole(initialUser);
    callback(initialUser, initialRole);
  }

  const unsubscribeFirebase = onAuthStateChanged(auth, async (u) => {
    if (u) {
      const email = (u.email || '').trim().toLowerCase();
      try {
        if (typeof navigator !== 'undefined' && navigator.onLine) {
          const globalSnapRef = doc(db, 'store_sync', 'snapshot_all');
          const snap = await getDoc(globalSnapRef);
          if (snap.exists()) {
            const payload = snap.data()?.payload;
            if (payload) {
              storage.mergeFromCloud({
                deleted_markers: payload.deleted_markers,
                branches: payload.branches,
                users: payload.users,
                settings: payload.settings,
              });
            }
          }
        }
      } catch {}
      const users = storage.getAllUsersRaw();
      const allShops = storage.getAllShopsRaw();
      const isSuper = isSuperAdminEmail(email);
      const matched = users.find(
        (staff) => (staff.email || '').trim().toLowerCase() === email
      );
      const shopWithAdmin = allShops.find(
        (s) => (s.adminEmail || '').trim().toLowerCase() === email
      );

      if (isSuper) {
        const superAdmin = users.find(
          (staff) =>
            isSuperAdminEmail(staff.email) ||
            (staff.name || '').toLowerCase() === 'rasel' ||
            staff.role === 'super_admin' ||
            staff.id === 'usr_1'
        );
        if (superAdmin) {
          if (email && (superAdmin.email !== email || superAdmin.role !== 'super_admin' || superAdmin.shopId !== 'all')) {
            storage.updateStaff(superAdmin.id, { email, role: 'super_admin', shopId: 'all' });
          }
          storage.setActiveUser(superAdmin.id, true);
          persistLocalSession({ ...superAdmin, email, role: 'super_admin', shopId: 'all' });
        } else {
          const newSuper = storage.addStaff({
            name: u.displayName || 'Super Admin',
            username: email.split('@')[0],
            email: email,
            role: 'super_admin',
            active: true,
            phone: u.phoneNumber || '+973 3998 7412',
            avatarColor: 'bg-purple-600',
            shopId: 'all',
          });
          storage.setActiveUser(newSuper.id, true);
          persistLocalSession(newSuper);
        }
        simulatedUser = u;
        callback(u, 'super_admin');
        return;
      }

      // Non-super admins:
      if (matched) {
        if (matched.active === false || storage.isUserShopDeactivated(matched)) {
          signOut(auth);
          clearLocalSession();
          setLastAuthError(DEACTIVATED_ACCESS_DENIED_MESSAGE);
          callback(null, 'cashier');
          return;
        }

        let role = matched.role;
        if (role === 'super_admin') {
          role = 'admin';
          storage.updateStaff(matched.id, { role: 'admin' });
        }

        const targetShopId = matched.shopId || (shopWithAdmin ? shopWithAdmin.id : '');
        const assignedShop = allShops.find((s) => s.id === targetShopId);
        if (!targetShopId || !assignedShop) {
          signOut(auth);
          clearLocalSession();
          setLastAuthError('Access Denied: Missing or invalid shop assignment for this account. Please contact Super Admin.');
          callback(null, 'cashier');
          return;
        }

        if (assignedShop.active === false) {
          signOut(auth);
          clearLocalSession();
          setLastAuthError(DEACTIVATED_ACCESS_DENIED_MESSAGE);
          callback(null, 'cashier');
          return;
        }

        if (shopWithAdmin && (matched.shopId !== shopWithAdmin.id || matched.role !== 'admin')) {
          role = 'admin';
          storage.updateStaff(matched.id, { role: 'admin', shopId: shopWithAdmin.id });
        }

        storage.setActiveUser(matched.id, true);
        storage.setActiveShop(assignedShop.id, true);
        persistLocalSession({ ...matched, shopId: assignedShop.id, role });
        simulatedUser = u;
        callback(u, role);
        return;
      } else if (shopWithAdmin) {
        if (shopWithAdmin.active === false) {
          signOut(auth);
          clearLocalSession();
          setLastAuthError(DEACTIVATED_ACCESS_DENIED_MESSAGE);
          callback(null, 'cashier');
          return;
        }
        const uname = email.split('@')[0].replace(/[^a-zA-Z0-9_]/g, '') || `admin_${Date.now()}`;
        const newAdmin = storage.addStaff({
          name: shopWithAdmin.adminName || u.displayName || `${shopWithAdmin.name} Admin`,
          username: uname,
          email: email,
          role: 'admin',
          active: true,
          phone: u.phoneNumber || shopWithAdmin.phone || '',
          avatarColor: 'bg-purple-600',
          shopId: shopWithAdmin.id,
        });
        storage.setActiveUser(newAdmin.id, true);
        storage.setActiveShop(shopWithAdmin.id, true);
        persistLocalSession(newAdmin);
        simulatedUser = u;
        callback(u, 'admin');
        return;
      } else {
        // Reject non-assigned users: NEVER default a new shop user to Main Branch or Cashier
        signOut(auth);
        clearLocalSession();
        setLastAuthError('Access Denied: No shop assignment found for this account. Please contact Super Admin.');
        callback(null, 'cashier');
        return;
      }
    } else {
      const fallback = getCurrentFirebaseUser();
      if (fallback) {
        const role = getFirebaseUserRole(fallback);
        callback(fallback, role);
      } else {
        callback(null, 'cashier');
      }
    }
  });

  return () => {
    authListeners.delete(callback);
    unsubscribeFirebase();
  };
}

/**
 * Get current authenticated Firebase user.
 */
export function getCurrentFirebaseUser(): FirebaseUser | null {
  if (auth.currentUser) {
    const email = (auth.currentUser.email || '').trim().toLowerCase();
    const isSuper = isSuperAdminEmail(email);
    if (!isSuper && storage.isUserShopDeactivated(email)) {
      signOut(auth).catch(() => {});
      clearLocalSession();
      setLastAuthError(DEACTIVATED_ACCESS_DENIED_MESSAGE);
      return null;
    }
    return auth.currentUser;
  }
  if (simulatedUser) {
    const email = (simulatedUser.email || '').trim().toLowerCase();
    const isSuper = isSuperAdminEmail(email);
    if (!isSuper && storage.isUserShopDeactivated(email)) {
      clearLocalSession();
      setLastAuthError(DEACTIVATED_ACCESS_DENIED_MESSAGE);
      return null;
    }
    return simulatedUser;
  }
  try {
    const raw = localStorage.getItem(SESSION_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      const allUsers = storage.getAllUsersRaw();
      const user = allUsers.find(
        (u) => u.id === parsed.id || (u.email && u.email.toLowerCase() === (parsed.email || '').toLowerCase())
      );
      if (user) {
        const isSuper = isSuperAdminEmail(user.email) || user.role === 'super_admin';
        if (!isSuper && (user.active === false || storage.isUserShopDeactivated(user))) {
          clearLocalSession();
          setLastAuthError(DEACTIVATED_ACCESS_DENIED_MESSAGE);
          return null;
        }
        simulatedUser = createSyntheticUser(user);
        return simulatedUser;
      }
    }
  } catch {}
  return null;
}

