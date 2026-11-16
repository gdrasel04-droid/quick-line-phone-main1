import { useState, useEffect, useCallback } from 'react';
import { User as FirebaseUser } from 'firebase/auth';
import {
  loginWithEmailAndPassword,
  registerWithEmailAndPassword,
  createStaffFirebaseAuthAccount,
  logoutFirebaseAuth,
  sendFirebasePasswordReset,
  subscribeToFirebaseAuthState,
  getCurrentFirebaseUser,
  getFirebaseUserRole,
  isSuperAdminEmail,
  AuthResult,
} from '../services/authService';
import { UserRole } from '../types';

export function useFirebaseAuth() {
  const [user, setUser] = useState<FirebaseUser | null>(() => getCurrentFirebaseUser());
  const [role, setRole] = useState<UserRole>(() => getFirebaseUserRole(getCurrentFirebaseUser()));
  const [loading, setLoading] = useState<boolean>(() => !getCurrentFirebaseUser());

  useEffect(() => {
    const unsubscribe = subscribeToFirebaseAuthState((u, r) => {
      setUser(u);
      setRole(r);
      setLoading(false);
    });
    return () => unsubscribe();
  }, []);

  const isSuperAdmin =
    role === 'super_admin' ||
    isSuperAdminEmail(user?.email);

  const canManageUsers = isSuperAdmin || role === 'admin';
  const canManageRoles = isSuperAdmin;
  const canManageShops = isSuperAdmin;
  const canBackup = isSuperAdmin || role === 'admin';
  const canFactoryReset = isSuperAdminEmail(user?.email);

  const login = useCallback(async (email: string, pass: string): Promise<AuthResult> => {
    setLoading(true);
    try {
      const res = await loginWithEmailAndPassword(email, pass);
      if (res.user) {
        setUser(res.user);
        setRole(res.role || getFirebaseUserRole(res.user));
      }
      return res;
    } finally {
      setLoading(false);
    }
  }, []);

  const register = useCallback(async (email: string, pass: string): Promise<AuthResult> => {
    setLoading(true);
    try {
      const res = await registerWithEmailAndPassword(email, pass);
      if (res.user) {
        setUser(res.user);
        setRole(getFirebaseUserRole(res.user));
      }
      return res;
    } finally {
      setLoading(false);
    }
  }, []);

  const logout = useCallback(async (): Promise<void> => {
    setLoading(true);
    try {
      await logoutFirebaseAuth();
      setUser(null);
      setRole('cashier');
    } finally {
      setLoading(false);
    }
  }, []);

  const resetPassword = useCallback(async (email: string): Promise<{ success: boolean; error?: string }> => {
    return sendFirebasePasswordReset(email);
  }, []);

  const createStaffAccount = useCallback(
    async (email: string, pass: string): Promise<AuthResult> => {
      return createStaffFirebaseAuthAccount(email, pass);
    },
    []
  );

  return {
    user,
    role,
    isSuperAdmin,
    canManageUsers,
    canManageRoles,
    canManageShops,
    canBackup,
    canFactoryReset,
    isAuthenticated: !!user,
    loading,
    login,
    register,
    logout,
    resetPassword,
    createStaffAccount,
  };
}

