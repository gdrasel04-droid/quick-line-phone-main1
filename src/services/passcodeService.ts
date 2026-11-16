import { storage } from './storage';
import { UserStaff, StoreSettings } from '../types';

export interface PasscodeConfig {
  enabled: boolean;
  hash?: string;
  salt?: string;
  updatedAt?: string;
}

const SESSION_UNLOCKED_PREFIX = 'quickline_passcode_unlocked_v1_';

/**
 * Generates a cryptographically secure 16-byte random hex salt
 */
export function generatePasscodeSalt(): string {
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    const arr = new Uint8Array(16);
    crypto.getRandomValues(arr);
    return Array.from(arr).map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

/**
 * Computes a secure SHA-256 hash using Web Crypto API.
 * The raw passcode is NEVER stored in plain text.
 */
export async function hashPasscode(passcode: string, salt: string): Promise<string> {
  const cleanPasscode = passcode.trim();
  const cleanSalt = salt.trim();
  const payload = `qlp_passcode_v1_${cleanSalt}_${cleanPasscode}`;

  if (typeof crypto !== 'undefined' && crypto.subtle && crypto.subtle.digest) {
    const encoder = new TextEncoder();
    const data = encoder.encode(payload);
    const hashBuffer = await crypto.subtle.digest('SHA-256', data);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
  }

  // Fallback for environments where crypto.subtle is unavailable
  let hash = 0;
  for (let i = 0; i < payload.length; i++) {
    const char = payload.charCodeAt(i);
    hash = (hash << 5) - hash + char;
    hash |= 0;
  }
  return Math.abs(hash).toString(16).padStart(16, '0');
}

/**
 * Verifies an entered 4-digit passcode against a stored salt & hash.
 */
export async function verifyPasscode(
  enteredPasscode: string,
  salt: string,
  expectedHash: string
): Promise<boolean> {
  if (!enteredPasscode || enteredPasscode.length !== 4) return false;
  if (!salt || !expectedHash) return false;
  const computed = await hashPasscode(enteredPasscode, salt);
  return computed === expectedHash;
}

/**
 * Checks whether the current window/tab session is already unlocked.
 * sessionStorage survives normal browser page reloads/refreshes (F5, location.reload),
 * but is wiped when the window or tab is closed (X/close action).
 */
export function isPasscodeSessionUnlocked(targetId: string): boolean {
  try {
    if (typeof sessionStorage === 'undefined') return true;
    const token = sessionStorage.getItem(`${SESSION_UNLOCKED_PREFIX}${targetId}`);
    return Boolean(token);
  } catch {
    return false;
  }
}

/**
 * Marks the session as unlocked in sessionStorage for this browsing tab
 */
export function markPasscodeSessionUnlocked(targetId: string): void {
  try {
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.setItem(`${SESSION_UNLOCKED_PREFIX}${targetId}`, Date.now().toString());
    }
  } catch {}
}

/**
 * Clears the session unlock token (e.g. on manual lock or sign out)
 */
export function clearPasscodeSessionUnlock(targetId?: string): void {
  try {
    if (typeof sessionStorage !== 'undefined') {
      if (targetId) {
        sessionStorage.removeItem(`${SESSION_UNLOCKED_PREFIX}${targetId}`);
      } else {
        const keysToRemove: string[] = [];
        for (let i = 0; i < sessionStorage.length; i++) {
          const k = sessionStorage.key(i);
          if (k && k.startsWith(SESSION_UNLOCKED_PREFIX)) {
            keysToRemove.push(k);
          }
        }
        keysToRemove.forEach((k) => sessionStorage.removeItem(k));
      }
    }
  } catch {}
}

/**
 * Resolves the active passcode configuration for the current user and shop context.
 * User-specific passcode takes precedence; otherwise falls back to shop-specific passcode.
 */
export function getActivePasscodeConfig(
  user?: UserStaff | null,
  shopId?: string
): {
  isConfigured: boolean;
  passcodeHash?: string;
  passcodeSalt?: string;
  scope: 'user' | 'shop' | 'none';
  targetId: string;
} {
  const activeUser = user || storage.getActiveUser();
  const activeShopId = shopId || storage.getActiveShopId();

  // 1. User-specific passcode
  if (activeUser?.passcodeEnabled && activeUser?.passcodeHash && activeUser?.passcodeSalt) {
    return {
      isConfigured: true,
      passcodeHash: activeUser.passcodeHash,
      passcodeSalt: activeUser.passcodeSalt,
      scope: 'user',
      targetId: activeUser.id,
    };
  }

  // 2. Shop-specific passcode
  const shopSettings = storage.getShopSettings(activeShopId);
  if (
    shopSettings?.appPasscodeEnabled &&
    shopSettings?.appPasscodeHash &&
    shopSettings?.appPasscodeSalt
  ) {
    return {
      isConfigured: true,
      passcodeHash: shopSettings.appPasscodeHash,
      passcodeSalt: shopSettings.appPasscodeSalt,
      scope: 'shop',
      targetId: activeShopId,
    };
  }

  return {
    isConfigured: false,
    scope: 'none',
    targetId: activeUser?.id || activeShopId || 'default',
  };
}

/**
 * Updates or removes the 4-digit passcode for a specific user
 */
export async function setUserPasscode(
  userId: string,
  passcode: string | null
): Promise<{ success: boolean; error?: string }> {
  try {
    if (!passcode) {
      // Disable user passcode
      storage.updateStaff(userId, {
        passcodeEnabled: false,
        passcodeHash: '',
        passcodeSalt: '',
        passcodeUpdatedAt: new Date().toISOString(),
      });
      clearPasscodeSessionUnlock(userId);
      return { success: true };
    }

    if (!/^\d{4}$/.test(passcode)) {
      return { success: false, error: 'Passcode must be exactly 4 digits.' };
    }

    const salt = generatePasscodeSalt();
    const hash = await hashPasscode(passcode, salt);

    storage.updateStaff(userId, {
      passcodeEnabled: true,
      passcodeHash: hash,
      passcodeSalt: salt,
      passcodeUpdatedAt: new Date().toISOString(),
    });

    markPasscodeSessionUnlocked(userId);
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to update user passcode' };
  }
}

/**
 * Updates or removes the shop-specific 4-digit app passcode
 */
export async function setShopPasscode(
  shopId: string,
  passcode: string | null
): Promise<{ success: boolean; error?: string }> {
  try {
    if (!passcode) {
      storage.updateSettings(
        {
          appPasscodeEnabled: false,
          appPasscodeHash: '',
          appPasscodeSalt: '',
          appPasscodeUpdatedAt: new Date().toISOString(),
        },
        shopId
      );
      clearPasscodeSessionUnlock(shopId);
      return { success: true };
    }

    if (!/^\d{4}$/.test(passcode)) {
      return { success: false, error: 'Passcode must be exactly 4 digits.' };
    }

    const salt = generatePasscodeSalt();
    const hash = await hashPasscode(passcode, salt);

    storage.updateSettings(
      {
        appPasscodeEnabled: true,
        appPasscodeHash: hash,
        appPasscodeSalt: salt,
        appPasscodeUpdatedAt: new Date().toISOString(),
      },
      shopId
    );

    markPasscodeSessionUnlocked(shopId);
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to update shop passcode' };
  }
}
