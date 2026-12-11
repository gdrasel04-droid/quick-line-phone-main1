import React, { useState, useEffect, useRef } from 'react';
import {
  Shield,
  ShieldCheck,
  Plus,
  Lock,
  UserCheck,
  Edit2,
  Trash2,
  Eye,
  EyeOff,
  KeyRound,
  LogOut,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  Building2,
  MapPin,
  Phone,
  Store,
  Users,
  UserX,
  Power,
  RefreshCw,
  Mail,
  Globe,
  Package,
  TrendingUp,
  Check,
  RotateCcw,
  Download,
  Calendar,
  Clock,
  PauseCircle,
  PlayCircle,
  PlusCircle,
  Sliders,
  Layers,
  UserCog,
  Infinity as InfinityIcon,
  Search,
} from 'lucide-react';
import {
  UserStaff,
  UserRole,
  ShopBranch,
  StaffRolePresetId,
  ShopFeatureOverrideEntry,
  ShopFeatureOverrideMode,
} from '../../types';
import { useStorage } from '../../hooks/useStorage';
import { useFirebaseAuth } from '../../hooks/useFirebaseAuth';
import { deleteUserFromCloud, isSuperAdminEmail, saveUserToCloud } from '../../services/authService';
import { syncService } from '../../services/syncService';
import firebaseConfig from '../../../firebase-applet-config.json';
import { APP_MODE_CONFIG } from '../../config/appMode';
import { FirebaseAuthModal } from '../../components/common/FirebaseAuthModal';
import {
  ReadOnlyShopLicenseCard,
  LicenseStatusBadge,
} from '../../components/common/ReadOnlyShopLicenseCard';
import {
  LicenseConfigFields,
  LicenseDraftState,
} from './components/LicenseConfigFields';
import {
  ManageShopLicenseModal,
  LicenseModalActionMode,
} from './components/ManageShopLicenseModal';
import { SubscriptionPlansManager } from './components/SubscriptionPlansManager';
import { ShopCustomFeaturesModal } from './components/ShopCustomFeaturesModal';
import {
  StaffLimitConfigFields,
  StaffLimitDraftState,
} from './components/StaffLimitConfigFields';
import { EditStaffLimitModal } from './components/EditStaffLimitModal';
import { CustomRoleBuilderModal } from './components/CustomRoleBuilderModal';
import {
  calculateLicenseConfig,
  formatLicenseDateDisplay,
  getTrustedBahrainDate,
  resolveShopLicenseInfo,
} from '../../utils/shopLicense';
import {
  STAFF_LIMIT_EXCEEDED_MESSAGE,
  calculateStaffLimitConfig,
  inferStaffLimitDraft,
  isStaffAllowanceConsumer,
  resolveShopStaffLimitInfo,
} from '../../utils/staffLimits';
import {
  STAFF_ROLE_PRESETS,
  getDefaultPresetIdForLegacyRole,
  getLegacyRoleForPresetId,
  getPresetDefinition,
  inferLegacyRoleFromCustomPermissions,
} from '../../utils/customRoles';
import { getFeaturesGroupedByCategory } from '../../utils/featureRegistry';

export const UsersView: React.FC = () => {
  const { state, storage, activeUser } = useStorage();
  const {
    user: firebaseUser,
    isAuthenticated,
    logout: firebaseLogout,
    resetPassword,
    createStaffAccount,
  } = useFirebaseAuth();
  const [authModalOpen, setAuthModalOpen] = useState(false);

  // Active view tab: 'users', 'shops', or 'plans' (Super Admin only)
  const [activeTab, setActiveTab] = useState<'users' | 'shops' | 'plans'>('users');

  // Cloud connection test state
  const [testingCloud, setTestingCloud] = useState(false);
  const [cloudTestResult, setCloudTestResult] = useState<{
    success: boolean;
    latencyMs?: number;
    error?: string;
    timestamp: string;
  } | null>(() => syncService.getLastTestInfo());

  // Toast notification
  const [toast, setToast] = useState<{
    message: string;
    type: 'success' | 'error' | 'info';
  } | null>(null);

  const handleTestCloudConnection = async () => {
    setTestingCloud(true);
    try {
      const res = await syncService.testCloudConnection();
      setCloudTestResult(res);
      setToast({
        message: res.success
          ? `Cloud Connection Test Successful (${res.latencyMs}ms roundtrip latency). Firebase is active and responsive.`
          : `Cloud Connection Warning: ${res.error || 'Connection failed'}`,
        type: res.success ? 'success' : 'error',
      });
    } catch (e: any) {
      setToast({
        message: e?.message || 'Failed to test cloud connection.',
        type: 'error',
      });
    } finally {
      setTestingCloud(false);
    }
  };

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => {
      setToast(null);
    }, 4500);
    return () => clearTimeout(timer);
  }, [toast]);

  // Add User State
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [addRoleChoice, setAddRoleChoice] = useState<string>('preset:cashier_pos');
  const [userShopId, setUserShopId] = useState<string>('branch_1');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [addActiveStatus, setAddActiveStatus] = useState(true);
  const [addAlsoFieldAgent, setAddAlsoFieldAgent] = useState(false);
  const [provisionWithFirebase, setProvisionWithFirebase] = useState(true);
  const [isSubmittingAdd, setIsSubmittingAdd] = useState(false);
  const [formError, setFormError] = useState('');

  // Edit User State
  const [editingUser, setEditingUser] = useState<UserStaff | null>(null);
  const [editName, setEditName] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editRoleChoice, setEditRoleChoice] = useState<string>('preset:cashier_pos');
  const [editShopId, setEditShopId] = useState<string>('branch_1');
  const [editPassword, setEditPassword] = useState('');
  const [showEditPassword, setShowEditPassword] = useState(false);
  const [editActiveStatus, setEditActiveStatus] = useState(true);
  const [editAlsoFieldAgent, setEditAlsoFieldAgent] = useState(false);
  const [isSubmittingEdit, setIsSubmittingEdit] = useState(false);
  const [editFormError, setEditFormError] = useState('');

  // Password reset sending state
  const [resetSendingEmail, setResetSendingEmail] = useState<string | null>(null);

  // Remove confirmation modal
  const [deleteConfirmUser, setDeleteConfirmUser] = useState<UserStaff | null>(null);
  const [deleteConfirmShop, setDeleteConfirmShop] = useState<ShopBranch | null>(null);
  const [isDeletingShop, setIsDeletingShop] = useState(false);
  const deletingShopRef = useRef(false);

  // Shop Branches State (Managed by Super Admin)
  const [addShopModalOpen, setAddShopModalOpen] = useState(false);
  const [editingShop, setEditingShop] = useState<ShopBranch | null>(null);
  const [viewingShop, setViewingShop] = useState<ShopBranch | null>(null);
  const [shopName, setShopName] = useState('');
  const [shopLocation, setShopLocation] = useState('');
  const [shopPhone, setShopPhone] = useState('');
  const [shopEmail, setShopEmail] = useState('');
  const [shopCr, setShopCr] = useState('');
  const [shopVat, setShopVat] = useState('');
  const [shopActive, setShopActive] = useState(true);
  const [shopIsMain, setShopIsMain] = useState(false);
  const [shopAdminName, setShopAdminName] = useState('');
  const [shopAdminEmail, setShopAdminEmail] = useState('');
  const [shopAdminPassword, setShopAdminPassword] = useState('');
  const [showShopAdminPassword, setShowShopAdminPassword] = useState(false);
  const [provisionAdminFirebase, setProvisionAdminFirebase] = useState(true);
  const [isSubmittingShop, setIsSubmittingShop] = useState(false);
  const [shopFormError, setShopFormError] = useState('');
  const [shopLicenseDraft, setShopLicenseDraft] = useState<LicenseDraftState>(() => {
    const today = getTrustedBahrainDate();
    const calc = calculateLicenseConfig({ licenseType: '1_month', startDate: today });
    return {
      licenseType: '1_month',
      startDate: today,
      expiryDate: calc.licenseExpiryDate || today,
      customDays: '30',
      notes: '',
    };
  });
  const [shopStaffLimitDraft, setShopStaffLimitDraft] = useState<StaffLimitDraftState>({
    limitType: 'unlimited',
    customMax: '5',
  });
  const [shopSubscriptionPlanId, setShopSubscriptionPlanId] = useState<string>('silver');
  const [shopSlotNumber, setShopSlotNumber] = useState<number>(1);
  const [shopFeatureOverrides, setShopFeatureOverrides] = useState<
    Record<string, ShopFeatureOverrideEntry>
  >({});
  const [showInlineCustomFeatures, setShowInlineCustomFeatures] = useState(false);
  const [inlineFeatureSearch, setInlineFeatureSearch] = useState('');
  const [licenseModalTarget, setLicenseModalTarget] = useState<{
    shop: ShopBranch;
    mode: LicenseModalActionMode;
  } | null>(null);
  const [customFeaturesModalShop, setCustomFeaturesModalShop] = useState<ShopBranch | null>(null);
  const [staffLimitModalShop, setStaffLimitModalShop] = useState<ShopBranch | null>(null);
  const [customRolesModalOpen, setCustomRolesModalOpen] = useState(false);
  const [customRolesModalShopId, setCustomRolesModalShopId] = useState<string | undefined>(undefined);
  const [demoCleanupModalOpen, setDemoCleanupModalOpen] = useState(false);
  const [demoCleanupReport, setDemoCleanupReport] = useState<{
    backupCreated: boolean;
    purgedUsers: string[];
    purgedShops: string[];
    preservedUsers: string[];
    preservedShops: string[];
  } | null>(null);

  const handleRunDemoCleanup = () => {
    const report = storage.purgeConfirmedDemoData();
    setDemoCleanupReport(report);
    setDemoCleanupModalOpen(true);
    syncService.triggerSync(100);
    setToast({
      message: 'Demo records cleaned up. Pre-cleanup safety backup created.',
      type: 'success',
    });
  };

  const handleDownloadPreCleanupBackup = () => {
    try {
      const backupStr = localStorage.getItem('quickline_pre_cleanup_backup_v1') || storage.exportData();
      const blob = new Blob([backupStr], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `QuickLinePhone_Pre_Cleanup_Backup_${new Date().toISOString().split('T')[0]}.json`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } catch (e) {
      console.warn('Download backup note:', e);
    }
  };

  // Role permissions checking
  const isSuperAdmin =
    storage.isSuperAdmin(activeUser) ||
    isSuperAdminEmail(firebaseUser?.email);

  const canManageUsers = isSuperAdmin || storage.canManageUsers(activeUser);
  const canAssignAdminRole = isSuperAdmin || activeUser?.role === 'admin';
  const canManageRoles = isSuperAdmin || (activeUser?.role === 'admin' && canManageUsers);
  const canManageShops = isSuperAdmin;

  const encodeRoleChoice = (u: Partial<UserStaff>): string => {
    if (u.customRoleId) return `custom:${u.customRoleId}`;
    if (u.role === 'admin') return 'admin';
    if (u.role === 'super_admin') return 'super_admin';
    if (u.rolePresetId && u.rolePresetId !== 'custom') return `preset:${u.rolePresetId}`;
    return `preset:${getDefaultPresetIdForLegacyRole((u.role as UserRole) || 'cashier')}`;
  };

  const decodeRoleChoice = (
    choice: string,
    targetShopId: string
  ): {
    role: UserRole;
    rolePresetId?: StaffRolePresetId;
    customRoleId?: string;
    customRoleName?: string;
  } => {
    if (choice === 'super_admin') {
      return { role: 'super_admin' };
    }
    if (choice === 'admin') {
      return { role: 'admin' };
    }
    if (choice.startsWith('custom:')) {
      const customId = choice.slice('custom:'.length);
      const customObj = storage.getCustomRoleByIdForShop(customId, targetShopId);
      if (customObj) {
        return {
          role: inferLegacyRoleFromCustomPermissions(customObj),
          rolePresetId: 'custom',
          customRoleId: customObj.id,
          customRoleName: customObj.name,
        };
      }
      return { role: 'cashier', rolePresetId: 'cashier_pos' };
    }
    if (choice.startsWith('preset:')) {
      const presetId = choice.slice('preset:'.length) as StaffRolePresetId;
      return {
        role: getLegacyRoleForPresetId(presetId, 'cashier'),
        rolePresetId: presetId,
      };
    }
    const fallbackRole = (choice as UserRole) || 'cashier';
    return {
      role: fallbackRole,
      rolePresetId: getDefaultPresetIdForLegacyRole(fallbackRole),
    };
  };

  const avatarByRole: Record<UserRole, string> = {
    super_admin: 'bg-gradient-to-tr from-purple-700 to-indigo-600',
    admin: 'bg-purple-600',
    manager: 'bg-emerald-600',
    cashier: 'bg-amber-600',
    technician: 'bg-blue-600',
    salesman: 'bg-indigo-600',
  };

  // User Handlers
  const handleOpenAddModal = () => {
    if (!canManageUsers) return;
    const branches = storage.getShops();
    if (branches.length === 0) {
      setToast({
        message: 'No shop branches registered yet. Please register your first shop in Manage Shops before adding shop staff.',
        type: 'info',
      });
      if (canManageShops) {
        setActiveTab('shops');
      }
      return;
    }
    const activeShopId = storage.getActiveShopId();
    const defaultShopId =
      activeShopId === 'all'
        ? branches.find((b) => b.isMain)?.id || branches[0]?.id || ''
        : activeShopId;
    setFormError('');
    setName('');
    setEmail('');
    setAddRoleChoice('preset:cashier_pos');
    setUserShopId(defaultShopId);
    setPassword('');
    setShowPassword(false);
    setAddActiveStatus(true);
    setAddAlsoFieldAgent(false);
    setProvisionWithFirebase(true);
    setIsSubmittingAdd(false);
    setAddModalOpen(true);
  };

  const handleOpenEditModal = (u: UserStaff) => {
    if (!canManageUsers) return;
    if (!canAssignAdminRole && (u.role === 'admin' || u.role === 'super_admin' || isSuperAdminEmail(u.email))) {
      setToast({
        message: 'Only Super Admin or Shop Admin can edit Admin accounts.',
        type: 'error',
      });
      return;
    }
    setEditingUser(u);
    setEditName(u.name || '');
    setEditEmail(u.email || '');
    setEditRoleChoice(encodeRoleChoice(u));
    setEditShopId(u.shopId || (u.role === 'super_admin' ? 'all' : 'branch_1'));
    setEditPassword('');
    setShowEditPassword(false);
    setEditActiveStatus(u.active !== false);
    setEditAlsoFieldAgent(Boolean(u.alsoEnableAsFieldAgent));
    setIsSubmittingEdit(false);
    setEditFormError('');
  };

  const handleAddUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageUsers) {
      setFormError('Authorization required to add users.');
      return;
    }

    const cleanName = name.trim();
    const cleanEmail = email.trim().toLowerCase();
    const cleanPassword = password;

    if (!cleanName || !cleanEmail || !cleanPassword.trim()) {
      setFormError('Please enter Name, Email, Role, and Password.');
      return;
    }

    if (cleanPassword.length < 6) {
      setFormError('Password must be at least 6 characters for Firebase Authentication.');
      return;
    }

    const targetShopId = isSuperAdmin
      ? (addRoleChoice === 'super_admin' ? 'all' : userShopId)
      : (activeUser?.shopId || storage.getActiveShopId());

    const decodedRole = decodeRoleChoice(addRoleChoice, targetShopId);

    // Super Admin role is permanently locked to gdrasel04@gmail.com
    if (decodedRole.role === 'super_admin' || cleanEmail === 'gdrasel04@gmail.com') {
      setFormError('The Super Admin role is permanently locked to gdrasel04@gmail.com. No new Super Admin can be created.');
      return;
    }

    if (!canAssignAdminRole && decodedRole.role === 'admin') {
      setFormError('Only Super Admin or Shop Admin can create a Shop Admin account.');
      return;
    }

    if (!targetShopId || targetShopId === 'all' || !storage.getAllShopsRaw().some((b) => b.id === targetShopId)) {
      setFormError('Please register and select a valid shop branch before creating a shop user.');
      return;
    }

    const duplicateEmail = storage.getAllUsersRaw().some(
      (u) => (u.email || '').trim().toLowerCase() === cleanEmail
    );
    if (duplicateEmail) {
      setFormError('A user with this email already exists.');
      return;
    }

    // Reserve a staff creation slot synchronously BEFORE async Firebase provisioning
    const reservation = storage.reserveStaffCreationSlot(targetShopId, {
      role: decodedRole.role,
      email: cleanEmail,
      active: addActiveStatus,
    });
    if (!reservation.allowed) {
      setFormError(reservation.error || STAFF_LIMIT_EXCEEDED_MESSAGE);
      return;
    }

    setIsSubmittingAdd(true);
    setFormError('');

    try {
      let createdUid = '';
      // Provision with Firebase Authentication if selected
      if (provisionWithFirebase) {
        const authRes = await createStaffAccount(cleanEmail, cleanPassword);
        if (authRes.uid) {
          createdUid = authRes.uid;
        } else if (authRes.user?.uid) {
          createdUid = authRes.user.uid;
        }
        if (!authRes.success || !createdUid) {
          setFormError(`Firebase Authentication: ${authRes.error || 'Could not provision account UID.'}`);
          setIsSubmittingAdd(false);
          return;
        }
      }

      const derivedUsername =
        cleanEmail.split('@')[0]?.replace(/[^a-z0-9_.-]/gi, '').toLowerCase() ||
        cleanName.toLowerCase().replace(/\s+/g, '');

      const added = storage.addStaff(
        {
          id: createdUid || undefined,
          name: cleanName,
          username: derivedUsername,
          email: cleanEmail,
          role: decodedRole.role,
          rolePresetId: decodedRole.rolePresetId,
          customRoleId: decodedRole.customRoleId,
          customRoleName: decodedRole.customRoleName,
          password: cleanPassword,
          phone: '',
          active: addActiveStatus,
          avatarColor: avatarByRole[decodedRole.role] || 'bg-blue-600',
          shopId: targetShopId,
          alsoEnableAsFieldAgent: decodedRole.role !== 'admin' ? addAlsoFieldAgent : false,
          createdAt: new Date().toISOString().split('T')[0],
        },
        { reservationToken: reservation.token }
      );

      if (addAlsoFieldAgent && decodedRole.role !== 'admin') {
        try {
          storage.linkStaffToFieldAgent(added.id, true);
        } catch (linkErr) {
          console.warn('linkStaffToFieldAgent add note:', linkErr);
        }
      }

      const uidToSave = createdUid || added.id;
      if (uidToSave) {
        saveUserToCloud(
          {
            id: uidToSave,
            name: cleanName,
            username: derivedUsername,
            email: cleanEmail,
            role: added.role,
            rolePresetId: added.rolePresetId,
            customRoleId: added.customRoleId,
            customRoleName: added.customRoleName,
            phone: '',
            active: addActiveStatus,
            avatarColor: avatarByRole[added.role] || 'bg-blue-600',
            shopId: targetShopId,
          },
          uidToSave
        ).catch((err) => console.warn('saveUserToCloud staff note:', err));
      }

      const roleDisplay =
        added.customRoleName ||
        getPresetDefinition(added.rolePresetId)?.name ||
        (added.role === 'admin' ? 'Shop Admin' : 'Staff');

      setToast({
        message: `${roleDisplay} "${cleanName}" (${cleanEmail}) created successfully${
          provisionWithFirebase ? ' with Firebase Authentication credentials' : ''
        }.`,
        type: 'success',
      });

      setAddModalOpen(false);
      setName('');
      setEmail('');
      setAddRoleChoice('preset:cashier_pos');
      setPassword('');
      setShowPassword(false);
      setFormError('');
    } catch (err: any) {
      setFormError(err?.message || 'Failed to create user account.');
    } finally {
      storage.releaseStaffCreationSlot(targetShopId, reservation.token);
      setIsSubmittingAdd(false);
    }
  };

  const handleUpdateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    if (!canManageUsers) {
      setEditFormError('Authorization required to edit users.');
      return;
    }

    const cleanName = editName.trim();
    const cleanEmail = editEmail.trim().toLowerCase();

    if (!cleanName || !cleanEmail) {
      setEditFormError('Please enter Name and Email.');
      return;
    }

    if (editPassword.trim() && editPassword.trim().length < 6) {
      setEditFormError('Password must be at least 6 characters for Firebase Authentication.');
      return;
    }

    const isProtectedSuperAdmin = (editingUser.email || '').trim().toLowerCase() === 'gdrasel04@gmail.com';
    const targetShopId = isProtectedSuperAdmin
      ? 'all'
      : (isSuperAdmin
          ? (editShopId === 'all' ? (shopBranches[0]?.id || '') : editShopId)
          : (editingUser.shopId || storage.getActiveShopId()));
    const decodedRole = decodeRoleChoice(editRoleChoice, targetShopId);

    if (decodedRole.role === 'super_admin' && !isProtectedSuperAdmin) {
      setEditFormError('The Super Admin role is permanently locked to gdrasel04@gmail.com.');
      return;
    }

    if (!canAssignAdminRole && (editingUser.role === 'admin' || decodedRole.role === 'admin')) {
      setEditFormError('Only Super Admin or Shop Admin can edit or assign the Shop Admin role.');
      return;
    }

    const duplicateEmail = state.users.some(
      (u) => u.id !== editingUser.id && (u.email || '').trim().toLowerCase() === cleanEmail
    );
    if (duplicateEmail) {
      setEditFormError('Another user with this email already exists.');
      return;
    }

    const derivedUsername =
      cleanEmail.split('@')[0]?.replace(/[^a-z0-9_.-]/gi, '').toLowerCase() ||
      cleanName.toLowerCase().replace(/\s+/g, '');

    setIsSubmittingEdit(true);

    try {
      const resolvedRole: UserRole = isProtectedSuperAdmin
        ? 'super_admin'
        : decodedRole.role === 'super_admin'
        ? 'admin'
        : decodedRole.role;

      const updates: Partial<UserStaff> = {
        name: cleanName,
        email: isProtectedSuperAdmin ? 'gdrasel04@gmail.com' : cleanEmail,
        username: derivedUsername,
        role: resolvedRole,
        rolePresetId: isProtectedSuperAdmin ? undefined : decodedRole.rolePresetId,
        customRoleId: isProtectedSuperAdmin ? undefined : decodedRole.customRoleId,
        customRoleName: isProtectedSuperAdmin ? undefined : decodedRole.customRoleName,
        active: isProtectedSuperAdmin ? true : editActiveStatus,
        shopId: targetShopId,
        avatarColor: avatarByRole[resolvedRole] || editingUser.avatarColor || 'bg-blue-600',
        ...(editPassword.trim() ? { password: editPassword } : {}),
      };

      storage.updateStaff(editingUser.id, updates);
      if (!isProtectedSuperAdmin && updates.role !== 'admin') {
        try {
          storage.linkStaffToFieldAgent(editingUser.id, editAlsoFieldAgent);
        } catch (linkErr) {
          console.warn('linkStaffToFieldAgent edit note:', linkErr);
        }
      }

      if (editingUser.id) {
        saveUserToCloud(
          {
            id: editingUser.id,
            name: updates.name,
            username: updates.username,
            email: updates.email,
            role: updates.role,
            rolePresetId: updates.rolePresetId,
            customRoleId: updates.customRoleId,
            customRoleName: updates.customRoleName,
            active: updates.active,
            avatarColor: updates.avatarColor,
            shopId: updates.shopId,
          },
          editingUser.id
        ).catch((err) => console.warn('saveUserToCloud update note:', err));
      }

      // If user was disabled and was currently active user, switch session
      if (!updates.active && activeUser.id === editingUser.id) {
        const fallback = state.users.find((u) => u.active && u.id !== editingUser.id);
        if (fallback) storage.setActiveUser(fallback.id);
      }

      setToast({
        message: `User "${updates.name}" updated successfully.`,
        type: 'success',
      });

      setEditingUser(null);
      setEditName('');
      setEditEmail('');
      setEditPassword('');
      setShowEditPassword(false);
      setEditFormError('');
    } catch (err: any) {
      setEditFormError(err?.message || 'Failed to update user account.');
    } finally {
      setIsSubmittingEdit(false);
    }
  };

  const handleToggleStatus = (u: UserStaff) => {
    if (!canManageUsers) return;
    const isProtected = isSuperAdminEmail(u.email);

    if (isProtected) {
      setToast({
        message: 'Primary Super Admin owner account cannot be disabled.',
        type: 'info',
      });
      return;
    }

    if (!canAssignAdminRole && (u.role === 'admin' || u.role === 'super_admin')) {
      setToast({
        message: 'Only Super Admin or Shop Admin can enable or disable Admin accounts.',
        type: 'error',
      });
      return;
    }

    const res = storage.toggleUserStatusWithResult(u.id);
    if (!res.success) {
      setToast({
        message: res.error || STAFF_LIMIT_EXCEEDED_MESSAGE,
        type: 'error',
      });
      return;
    }

    const nextStatus = res.active === true;
    if (u.id) {
      const refreshed = storage.getAllUsersRaw().find((x) => x.id === u.id) || u;
      saveUserToCloud(
        {
          id: refreshed.id,
          name: refreshed.name,
          username: refreshed.username,
          email: refreshed.email,
          role: refreshed.role,
          rolePresetId: refreshed.rolePresetId,
          customRoleId: refreshed.customRoleId,
          customRoleName: refreshed.customRoleName,
          phone: refreshed.phone || '',
          active: nextStatus,
          avatarColor: refreshed.avatarColor,
          shopId: refreshed.shopId,
        },
        refreshed.id
      ).catch((err) => console.warn('saveUserToCloud toggle status note:', err));
    }

    setToast({
      message: `User "${u.name}" has been ${nextStatus ? 'enabled (Active)' : 'disabled'}.`,
      type: nextStatus ? 'success' : 'info',
    });
  };

  const handleSendPasswordReset = async (targetEmail?: string, userName?: string) => {
    const cleanEmail = (targetEmail || '').trim().toLowerCase();
    if (!cleanEmail) {
      setToast({
        message: 'No email address registered for this user.',
        type: 'error',
      });
      return;
    }

    setResetSendingEmail(cleanEmail);
    try {
      const res = await resetPassword(cleanEmail);
      if (res.success) {
        setToast({
          message: `Firebase password reset link sent to ${cleanEmail}${
            userName ? ` (${userName})` : ''
          }.`,
          type: 'success',
        });
      } else {
        setToast({
          message: res.error || 'Failed to send password reset email.',
          type: 'error',
        });
      }
    } catch (err: any) {
      setToast({
        message: err?.message || 'Failed to send password reset email.',
        type: 'error',
      });
    } finally {
      setResetSendingEmail(null);
    }
  };

  const handleConfirmDeleteUser = () => {
    if (!deleteConfirmUser || !canManageUsers) return;
    const isProtected = isSuperAdminEmail(deleteConfirmUser.email);

    if (isProtected) {
      setToast({
        message: 'Super Admin owner account cannot be removed.',
        type: 'error',
      });
      setDeleteConfirmUser(null);
      return;
    }

    if (!canAssignAdminRole && (deleteConfirmUser.role === 'admin' || deleteConfirmUser.role === 'super_admin')) {
      setToast({
        message: 'Only Super Admin or Shop Admin can remove Admin accounts.',
        type: 'error',
      });
      setDeleteConfirmUser(null);
      return;
    }

    if (state.users.length <= 1) {
      setToast({
        message: 'Cannot remove the last remaining system user.',
        type: 'error',
      });
      setDeleteConfirmUser(null);
      return;
    }

    const removedId = deleteConfirmUser.id;
    const removedEmail = deleteConfirmUser.email;
    const removedName = deleteConfirmUser.name;
    storage.deleteStaff(removedId);
    void deleteUserFromCloud(removedId, removedEmail);
    setDeleteConfirmUser(null);

    setToast({
      message: `User "${removedName}" was successfully removed.`,
      type: 'info',
    });
  };

  const getExtraShopSlotAllocations = (branches: ShopBranch[]) => {
    const maxSlots = APP_MODE_CONFIG.maxExtraShopSlots || 10;
    const extraBranches = branches.filter(
      (b) => !b.isMain && b.id !== APP_MODE_CONFIG.primaryShopId && b.id !== 'all'
    );
    const slotMap = new Map<number, ShopBranch>();
    const unslotted: ShopBranch[] = [];
    for (const br of extraBranches) {
      if (
        typeof br.slotNumber === 'number' &&
        br.slotNumber >= 1 &&
        br.slotNumber <= maxSlots &&
        !slotMap.has(br.slotNumber)
      ) {
        slotMap.set(br.slotNumber, br);
      } else {
        unslotted.push(br);
      }
    }
    for (let slot = 1; slot <= maxSlots && unslotted.length > 0; slot++) {
      if (!slotMap.has(slot)) {
        slotMap.set(slot, unslotted.shift()!);
      }
    }
    return { maxSlots, slotMap, extraBranches };
  };

  // Shop Handlers (Super Admin)
  const handleOpenAddShop = (preferredSlot?: number) => {
    if (!canManageShops) return;
    const { maxSlots, slotMap, extraBranches } = getExtraShopSlotAllocations(shopBranches);
    if (extraBranches.length >= maxSlots) {
      setToast({
        message: `All ${maxSlots} extra shop slots (Slot 1 – Slot ${maxSlots}) are currently used alongside Primary Shop. Delete an unused shop slot before adding a new one.`,
        type: 'error',
      });
      return;
    }

    let chosenSlot =
      typeof preferredSlot === 'number' &&
      preferredSlot >= 1 &&
      preferredSlot <= maxSlots &&
      !slotMap.has(preferredSlot)
        ? preferredSlot
        : 0;
    if (!chosenSlot) {
      for (let s = 1; s <= maxSlots; s++) {
        if (!slotMap.has(s)) {
          chosenSlot = s;
          break;
        }
      }
    }

    setShopSlotNumber(chosenSlot || 1);
    setShopFormError('');
    setShopName('');
    setShopLocation('');
    setShopPhone('');
    setShopEmail('');
    setShopCr('');
    setShopVat('');
    setShopActive(true);
    setShopIsMain(false);
    setShopAdminName('');
    setShopAdminEmail('');
    setShopAdminPassword('');
    setShowShopAdminPassword(false);
    setProvisionAdminFirebase(true);
    const today = getTrustedBahrainDate();
    const initCalc = calculateLicenseConfig({ licenseType: '1_month', startDate: today });
    setShopLicenseDraft({
      licenseType: '1_month',
      startDate: today,
      expiryDate: initCalc.licenseExpiryDate || today,
      customDays: '30',
      notes: '',
    });
    setShopStaffLimitDraft({ limitType: 'custom', customMax: '5' });
    setShopSubscriptionPlanId('silver');
    setShopFeatureOverrides({});
    setShowInlineCustomFeatures(false);
    setInlineFeatureSearch('');
    setIsSubmittingShop(false);
    setAddShopModalOpen(true);
  };

  const handleOpenEditShop = (shop: ShopBranch) => {
    if (!canManageShops) return;
    setEditingShop(shop);
    setShopName(shop.name);
    setShopLocation(shop.location);
    setShopPhone(shop.phone || '');
    setShopEmail(shop.email || '');
    setShopCr(shop.crNumber || '');
    setShopVat(shop.vatNumber || '');
    setShopActive(shop.active !== false);
    setShopIsMain(shop.isMain || false);
    setShopAdminName(shop.adminName || '');
    setShopAdminEmail(shop.adminEmail || '');
    setShopAdminPassword('');
    setShowShopAdminPassword(false);
    setProvisionAdminFirebase(true);
    setShopStaffLimitDraft(inferStaffLimitDraft(shop));
    setShopSubscriptionPlanId(shop.subscriptionPlanId || 'silver');
    setIsSubmittingShop(false);
    setShopFormError('');
  };

  const handleToggleShopStatus = (shop: ShopBranch) => {
    if (!canManageShops) return;
    if (shop.isMain) {
      setToast({
        message: 'Primary headquarters branch cannot be deactivated.',
        type: 'info',
      });
      return;
    }
    const nextStatus = shop.active === false;
    const success = storage.toggleShopStatus(shop.id);
    if (success) {
      setToast({
        message: `Shop "${shop.name}" has been ${nextStatus ? 'activated (Live)' : 'deactivated (Disabled)'}.`,
        type: nextStatus ? 'success' : 'info',
      });
      if (viewingShop?.id === shop.id) {
        setViewingShop({ ...viewingShop, active: nextStatus });
      }
      const updatedShop = storage.getAllShopsRaw().find((b) => b.id === shop.id);
      if (updatedShop) {
        void syncService.pushShopToCloud(updatedShop);
      }
    }
  };

  const handleConfirmDeleteShop = async () => {
    if (!deleteConfirmShop || !canManageShops || deletingShopRef.current) return;
    deletingShopRef.current = true;
    setIsDeletingShop(true);
    try {
      const shopToDelete = deleteConfirmShop;
      const sName = shopToDelete.name;
      const shopId = shopToDelete.id;
      const success = storage.deleteShop(shopId);
      if (success) {
        setToast({
          message: `Shop "${sName}" deleted. Synchronizing deletion with cloud database...`,
          type: 'info',
        });
        if (viewingShop?.id === shopId) {
          setViewingShop(null);
        }
        try {
          const cloudRes = await syncService.deleteShopFromCloud(shopId);
          if (cloudRes.success) {
            setToast({
              message: `Shop "${sName}" and all associated records permanently removed from central database.`,
              type: 'success',
            });
          } else {
            setToast({
              message: `Shop "${sName}" deleted locally. Note: ${cloudRes.error}`,
              type: 'warning',
            });
          }
        } catch (err: any) {
          console.warn('Shop cloud delete note:', err);
        }
      } else {
        setToast({
          message: `Failed to delete shop "${sName}". Primary headquarters branch cannot be deleted.`,
          type: 'info',
        });
      }
      setDeleteConfirmShop(null);
    } finally {
      deletingShopRef.current = false;
      setIsDeletingShop(false);
    }
  };

  const handleSaveAddShop = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageShops) {
      setShopFormError('Only Super Admin can manage shops and branches.');
      return;
    }
    const cleanName = shopName.trim();
    const cleanLoc = shopLocation.trim();
    if (!cleanName || !cleanLoc) {
      setShopFormError('Please enter Shop Name and Address / Location.');
      return;
    }

    const cleanAdminEmail = shopAdminEmail.trim().toLowerCase();
    const cleanAdminPassword = shopAdminPassword.trim();
    const cleanAdminName = shopAdminName.trim() || `${cleanName} Admin`;

    if (shopLicenseDraft.licenseType === 'custom_days') {
      const parsedDays = parseInt(shopLicenseDraft.customDays, 10);
      if (!Number.isFinite(parsedDays) || parsedDays < 1) {
        setShopFormError('Please enter a valid custom license duration (minimum 1 day).');
        return;
      }
    }
    if (shopLicenseDraft.licenseType === 'custom_dates') {
      if (!shopLicenseDraft.expiryDate) {
        setShopFormError('Please select a License Expiry Date.');
        return;
      }
      if (shopLicenseDraft.startDate && shopLicenseDraft.expiryDate < shopLicenseDraft.startDate) {
        setShopFormError('License Expiry Date cannot be earlier than Start Date.');
        return;
      }
    }

    if (cleanAdminEmail) {
      if (cleanAdminEmail === 'gdrasel04@gmail.com') {
        setShopFormError('gdrasel04@gmail.com is the permanent global Super Admin and cannot be assigned as a branch admin.');
        return;
      }
      if (!cleanAdminEmail.includes('@') || !cleanAdminEmail.includes('.')) {
        setShopFormError('Please enter a valid Admin email address.');
        return;
      }
      if (!cleanAdminPassword || cleanAdminPassword.length < 6) {
        setShopFormError('Please enter an Admin password with at least 6 characters.');
        return;
      }
    }

    setIsSubmittingShop(true);
    setShopFormError('');

    try {
      let createdUid = '';
      if (cleanAdminEmail && cleanAdminPassword) {
        const authRes = await createStaffAccount(cleanAdminEmail, cleanAdminPassword);
        if (authRes.uid) {
          createdUid = authRes.uid;
        } else if (authRes.user?.uid) {
          createdUid = authRes.user.uid;
        }
        if (!authRes.success || !createdUid) {
          setShopFormError(
            `Firebase Authentication: ${authRes.error || 'Could not provision shop admin account.'}`
          );
          setIsSubmittingShop(false);
          return;
        }
      }

      if (shopStaffLimitDraft.limitType === 'custom') {
        const parsedLimit = parseInt(shopStaffLimitDraft.customMax, 10);
        if (!Number.isFinite(parsedLimit) || parsedLimit < 1) {
          setShopFormError('Please enter a valid custom staff account limit (minimum 1).');
          setIsSubmittingShop(false);
          return;
        }
      }

      const staffLimitCfg = calculateStaffLimitConfig({
        limitType: shopStaffLimitDraft.limitType,
        customMax: parseInt(shopStaffLimitDraft.customMax, 10) || 1,
      });

      const licCalc = calculateLicenseConfig({
        licenseType: shopLicenseDraft.licenseType,
        startDate: shopLicenseDraft.startDate || getTrustedBahrainDate(),
        expiryDate: shopLicenseDraft.expiryDate,
        customDays: parseInt(shopLicenseDraft.customDays, 10) || 30,
        statusOverride: shopActive ? 'active' : 'suspended',
      });

      const newShop = storage.addShop({
        name: cleanName,
        location: cleanLoc,
        phone: shopPhone.trim(),
        email: shopEmail.trim(),
        crNumber: shopCr.trim(),
        vatNumber: shopVat.trim(),
        isMain: false,
        slotNumber: shopSlotNumber,
        active: shopActive,
        adminEmail: cleanAdminEmail || undefined,
        adminName: cleanAdminName || undefined,
        adminPassword: cleanAdminPassword || undefined,
        ...(createdUid ? { adminUserId: createdUid } : {}),
        licenseType: licCalc.licenseType,
        licenseStartDate: licCalc.licenseStartDate,
        licenseExpiryDate: licCalc.licenseExpiryDate,
        licenseDurationDays: licCalc.licenseDurationDays,
        licenseExpiresAtMs: licCalc.licenseExpiresAtMs,
        licenseStatusOverride: licCalc.licenseStatusOverride,
        licenseUpdatedAt: new Date().toISOString(),
        licenseUpdatedBy: activeUser?.email || firebaseUser?.email || 'Super Admin',
        licenseNotes: shopLicenseDraft.notes.trim() || undefined,
        subscriptionPlanId: shopSubscriptionPlanId || 'silver',
        featureOverrides: shopFeatureOverrides,
        subscriptionUpdatedAt: new Date().toISOString(),
        subscriptionUpdatedBy: activeUser?.email || firebaseUser?.email || 'Super Admin',
        staffLimitType: staffLimitCfg.staffLimitType,
        maxStaffLimit: staffLimitCfg.maxStaffLimit,
        staffLimitUpdatedAt: new Date().toISOString(),
        staffLimitUpdatedBy: activeUser?.email || firebaseUser?.email || 'Super Admin',
      });

      if (!newShop) {
        setShopFormError(
          `Maximum ${APP_MODE_CONFIG.maxExtraShopSlots || 10} extra shop slots limit reached alongside the Primary Shop.`
        );
        setIsSubmittingShop(false);
        return;
      }

      if (newShop && cleanAdminEmail) {
        const users = storage.getAllUsersRaw();
        const existing = users.find((u) => (u.email || '').trim().toLowerCase() === cleanAdminEmail);
        const derivedUsername =
          cleanAdminEmail.split('@')[0]?.replace(/[^a-z0-9_.-]/gi, '').toLowerCase() ||
          `admin_${Date.now()}`;
        let localStaffUser: any = null;
        if (existing) {
          localStaffUser = storage.updateStaff(existing.id, {
            name: cleanAdminName,
            role: 'admin',
            shopId: newShop.id,
            password: cleanAdminPassword || existing.password,
            active: true,
          });
        } else {
          localStaffUser = storage.addStaff({
            id: createdUid || undefined,
            name: cleanAdminName,
            username: derivedUsername,
            email: cleanAdminEmail,
            role: 'admin',
            password: cleanAdminPassword,
            shopId: newShop.id,
            phone: shopPhone.trim() || '',
            active: true,
            avatarColor: 'bg-purple-600',
          });
        }

        const userUidToSave = createdUid || localStaffUser?.id;
        if (userUidToSave) {
          try {
            await saveUserToCloud({
              id: userUidToSave,
              name: cleanAdminName,
              username: derivedUsername,
              email: cleanAdminEmail,
              role: 'admin',
              shopId: newShop.id,
              phone: shopPhone.trim() || '',
              active: true,
            }, userUidToSave);
          } catch (uCloudErr) {
            console.warn('saveUserToCloud note:', uCloudErr);
          }
        }
      }

      if (newShop) {
        try {
          await syncService.pushShopToCloud(newShop);
        } catch (pushErr) {
          console.warn('Push shop to cloud note:', pushErr);
        }
      }

      setToast({
        message: cleanAdminEmail
          ? `Shop "${cleanName}" and Admin account "${cleanAdminEmail}" saved centrally in Firebase.`
          : `Shop "${cleanName}" created successfully.`,
        type: 'success',
      });

      setAddShopModalOpen(false);
      setShopName('');
      setShopLocation('');
      setShopPhone('');
      setShopEmail('');
      setShopCr('');
      setShopVat('');
      setShopIsMain(false);
      setShopAdminName('');
      setShopAdminEmail('');
      setShopAdminPassword('');
      setShopFormError('');
    } catch (err: any) {
      setShopFormError(err?.message || 'Failed to create shop.');
    } finally {
      setIsSubmittingShop(false);
    }
  };

  const handleSaveEditShop = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingShop || !canManageShops) return;
    const cleanName = shopName.trim();
    const cleanLoc = shopLocation.trim();
    if (!cleanName || !cleanLoc) {
      setShopFormError('Please enter Shop Name and Address / Location.');
      return;
    }

    const cleanAdminEmail = shopAdminEmail.trim().toLowerCase();
    const cleanAdminPassword = shopAdminPassword.trim();
    const cleanAdminName = shopAdminName.trim() || `${cleanName} Admin`;

    if (cleanAdminEmail) {
      if (cleanAdminEmail === 'gdrasel04@gmail.com') {
        setShopFormError('gdrasel04@gmail.com is the permanent global Super Admin and cannot be assigned as a branch admin.');
        return;
      }
      if (!cleanAdminEmail.includes('@') || !cleanAdminEmail.includes('.')) {
        setShopFormError('Please enter a valid Admin email address.');
        return;
      }
      if (cleanAdminPassword && cleanAdminPassword.length < 6) {
        setShopFormError('Admin password must be at least 6 characters.');
        return;
      }
    }

    setIsSubmittingShop(true);
    setShopFormError('');

    try {
      let editAuthUid = '';
      if (cleanAdminEmail && cleanAdminPassword && provisionAdminFirebase) {
        const authRes = await createStaffAccount(cleanAdminEmail, cleanAdminPassword);
        if (authRes.uid) {
          editAuthUid = authRes.uid;
        } else if (authRes.user?.uid) {
          editAuthUid = authRes.user.uid;
        }
        if (!authRes.success || !editAuthUid) {
          setShopFormError(
            `Firebase Authentication: ${authRes.error || 'Could not verify or provision shop admin account.'}`
          );
          setIsSubmittingShop(false);
          return;
        }
      }

      if (shopStaffLimitDraft.limitType === 'custom') {
        const parsedLimit = parseInt(shopStaffLimitDraft.customMax, 10);
        if (!Number.isFinite(parsedLimit) || parsedLimit < 1) {
          setShopFormError('Please enter a valid custom staff account limit (minimum 1).');
          setIsSubmittingShop(false);
          return;
        }
      }

      const staffLimitCfg = calculateStaffLimitConfig({
        limitType: shopStaffLimitDraft.limitType,
        customMax: parseInt(shopStaffLimitDraft.customMax, 10) || 1,
      });

      storage.updateShop(editingShop.id, {
        name: cleanName,
        location: cleanLoc,
        phone: shopPhone.trim(),
        email: shopEmail.trim(),
        crNumber: shopCr.trim(),
        vatNumber: shopVat.trim(),
        isMain: shopIsMain,
        active: editingShop.isMain ? true : shopActive,
        adminEmail: cleanAdminEmail || undefined,
        adminName: cleanAdminName || undefined,
        subscriptionPlanId: shopSubscriptionPlanId || editingShop.subscriptionPlanId || 'silver',
        subscriptionUpdatedAt: new Date().toISOString(),
        subscriptionUpdatedBy: activeUser?.email || firebaseUser?.email || 'Super Admin',
        staffLimitType: staffLimitCfg.staffLimitType,
        maxStaffLimit: staffLimitCfg.maxStaffLimit,
        staffLimitUpdatedAt: new Date().toISOString(),
        staffLimitUpdatedBy: activeUser?.email || firebaseUser?.email || 'Super Admin',
      });

      if (cleanAdminEmail) {
        const users = storage.getAllUsersRaw();
        const existing = users.find((u) => (u.email || '').trim().toLowerCase() === cleanAdminEmail);
        const derivedUsername =
          cleanAdminEmail.split('@')[0]?.replace(/[^a-z0-9_.-]/gi, '').toLowerCase() ||
          `admin_${Date.now()}`;
        let savedAdminUser: any = existing || null;
        if (existing) {
          savedAdminUser = storage.updateStaff(existing.id, {
            name: cleanAdminName,
            role: 'admin',
            shopId: editingShop.id,
            active: true,
            ...(cleanAdminPassword ? { password: cleanAdminPassword } : {}),
          });
        } else if (cleanAdminPassword) {
          savedAdminUser = storage.addStaff({
            id: editAuthUid || undefined,
            name: cleanAdminName,
            username: derivedUsername,
            email: cleanAdminEmail,
            role: 'admin',
            password: cleanAdminPassword,
            shopId: editingShop.id,
            phone: shopPhone.trim() || '',
            active: true,
            avatarColor: 'bg-purple-600',
          });
        }
        const uidToSync = editAuthUid || savedAdminUser?.id;
        if (uidToSync) {
          if (existing && editAuthUid && existing.id !== editAuthUid) {
            void deleteUserFromCloud(existing.id);
          }
          try {
            await saveUserToCloud(
              {
                id: uidToSync,
                name: cleanAdminName,
                username: derivedUsername,
                email: cleanAdminEmail,
                role: 'admin',
                shopId: editingShop.id,
                phone: shopPhone.trim() || '',
                active: true,
              },
              uidToSync
            );
          } catch (uCloudErr) {
            console.warn('saveUserToCloud edit note:', uCloudErr);
          }
        }
      }

      const updatedShop = storage.getAllShopsRaw().find((b) => b.id === editingShop.id) || editingShop;
      try {
        await syncService.pushShopToCloud(updatedShop);
      } catch (pushErr) {
        console.warn('Push updated shop to cloud note:', pushErr);
      }

      setToast({
        message: `Shop "${cleanName}" updated successfully.`,
        type: 'success',
      });

      if (viewingShop?.id === editingShop.id) {
        setViewingShop({
          ...updatedShop,
          name: cleanName,
          location: cleanLoc,
          phone: shopPhone.trim(),
          email: shopEmail.trim(),
          crNumber: shopCr.trim(),
          vatNumber: shopVat.trim(),
          isMain: shopIsMain,
          active: editingShop.isMain ? true : shopActive,
          adminEmail: cleanAdminEmail || undefined,
          adminName: cleanAdminName || undefined,
        });
      }

      setEditingShop(null);
      setShopFormError('');
    } catch (err: any) {
      setShopFormError(err?.message || 'Failed to update shop.');
    } finally {
      setIsSubmittingShop(false);
    }
  };

  const handleSuspendOrReactivateLicense = async (shop: ShopBranch, suspend: boolean) => {
    if (!canManageShops) return;
    if (suspend && shop.isMain) {
      setToast({
        message: 'Primary headquarters branch cannot be suspended.',
        type: 'info',
      });
      return;
    }

    const updated = suspend
      ? storage.suspendShopLicense(shop.id)
      : storage.reactivateShopLicense(shop.id);

    if (updated) {
      if (viewingShop?.id === shop.id) {
        setViewingShop(updated);
      }
      try {
        await syncService.pushShopToCloud(updated);
      } catch (err) {
        console.warn('Cloud license push note:', err);
      }
      setToast({
        message: suspend
          ? `Shop "${shop.name}" suspended. Business data remains 100% preserved.`
          : `Shop "${shop.name}" reactivated. Admin and staff access restored.`,
        type: suspend ? 'info' : 'success',
      });
    }
  };

  const handleApplyLicenseModalUpdate = async (params: {
    mode: LicenseModalActionMode;
    draft: LicenseDraftState;
    extendDays?: number;
    extendPreset?: '30d' | '90d' | '6m' | '1y' | 'custom';
    reactivateIfSuspended?: boolean;
  }) => {
    if (!licenseModalTarget || !canManageShops) return;
    const targetShop = licenseModalTarget.shop;
    let updated: ShopBranch | null = null;

    if (params.mode === 'extend') {
      updated = storage.extendShopLicense(targetShop.id, {
        addDays:
          params.extendPreset === '6m' || params.extendPreset === '1y'
            ? undefined
            : params.extendDays || 30,
        addMonths: params.extendPreset === '6m' ? 6 : undefined,
        addYears: params.extendPreset === '1y' ? 1 : undefined,
        reactivateIfSuspended: params.reactivateIfSuspended,
      });
    } else if (params.mode === 'renew') {
      updated = storage.renewShopLicense(targetShop.id, {
        licenseType: params.draft.licenseType,
        startDate: params.draft.startDate,
        expiryDate: params.draft.expiryDate,
        customDays: parseInt(params.draft.customDays, 10) || 30,
        notes: params.draft.notes.trim() || undefined,
      });
    } else {
      updated = storage.updateShopLicense(targetShop.id, {
        licenseType: params.draft.licenseType,
        startDate: params.draft.startDate,
        expiryDate: params.draft.expiryDate,
        customDays: parseInt(params.draft.customDays, 10) || 30,
        notes: params.draft.notes.trim() || undefined,
      });
    }

    if (updated) {
      if (viewingShop?.id === updated.id) {
        setViewingShop(updated);
      }
      try {
        await syncService.pushShopToCloud(updated);
      } catch (err) {
        console.warn('Cloud license push note:', err);
      }
      const nextInfo = resolveShopLicenseInfo(updated);
      setToast({
        message: `License updated for "${updated.name}": ${nextInfo.licenseTypeLabel} (${nextInfo.statusLabel}).`,
        type: 'success',
      });
    }
  };

  const getRoleLabel = (u: UserStaff): string => {
    const isSA =
      u.role === 'super_admin' ||
      isSuperAdminEmail(u.email) ||
      u.name.trim().toLowerCase() === 'rasel';
    if (isSA) return 'Super Admin';
    if (u.customRoleId) {
      const customObj = storage.getCustomRoleByIdForShop(u.customRoleId, u.shopId);
      if (customObj?.name) return customObj.name;
      if (u.customRoleName) return u.customRoleName;
    }
    if (u.rolePresetId && u.rolePresetId !== 'custom') {
      const preset = getPresetDefinition(u.rolePresetId);
      if (preset) return preset.name;
    }
    switch (u.role) {
      case 'admin':
        return 'Admin';
      case 'manager':
        return 'Manager';
      case 'cashier':
        return 'Cashier';
      case 'technician':
        return 'Technical';
      case 'salesman':
        return 'Salesman';
      default:
        return u.role;
    }
  };

  const getRoleBadge = (u: UserStaff) => {
    const isSA = isSuperAdminEmail(u.email);
    if (isSA) {
      return (
        <span className="bg-gradient-to-r from-purple-700 to-indigo-700 text-white shadow-xs px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider flex items-center gap-1 w-fit">
          <Shield className="w-3 h-3 text-amber-300" />
          <span>Super Admin</span>
        </span>
      );
    }
    if (u.customRoleId) {
      const label = getRoleLabel(u);
      return (
        <span className="bg-violet-100 text-violet-800 border border-violet-200 px-2.5 py-0.5 rounded-full text-[10px] font-bold tracking-wide inline-flex items-center gap-1">
          <UserCog className="w-3 h-3 text-violet-600" />
          <span>{label}</span>
        </span>
      );
    }
    if (u.rolePresetId && u.rolePresetId !== 'custom') {
      const preset = getPresetDefinition(u.rolePresetId);
      if (preset && (preset.presetId === 'inventory_purchase_clerk' || preset.presetId === 'accounts_audit')) {
        return (
          <span className="bg-teal-100 text-teal-800 px-2.5 py-0.5 rounded-full text-[10px] font-bold">
            {preset.name}
          </span>
        );
      }
    }
    switch (u.role) {
      case 'admin':
        return (
          <span className="bg-purple-100 text-purple-800 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase">
            Admin
          </span>
        );
      case 'manager':
        return (
          <span className="bg-blue-100 text-blue-800 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase">
            Manager
          </span>
        );
      case 'technician':
        return (
          <span className="bg-amber-100 text-amber-800 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase">
            Technical
          </span>
        );
      case 'salesman':
        return (
          <span className="bg-indigo-100 text-indigo-800 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase">
            Salesman
          </span>
        );
      case 'cashier':
      default:
        return (
          <span className="bg-slate-100 text-slate-700 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase">
            Cashier
          </span>
        );
    }
  };

  const shopBranches = storage.getShops();
  const currentShop = storage.getActiveShop();
  const visibleBranches = isSuperAdmin
    ? shopBranches
    : shopBranches.filter((b) => b.id === storage.getActiveShopId());

  return (
    <div className="space-y-5 pb-12">
      {/* Header with Navigation Tabs */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-xl lg:text-2xl font-black text-slate-900 tracking-tight">
              User &amp; Access Management
            </h2>
            {isSuperAdmin ? (
              <span className="bg-purple-100 text-purple-800 border border-purple-200 text-[10px] font-bold px-2 py-0.5 rounded-full uppercase flex items-center gap-1">
                <Shield className="w-3 h-3 text-purple-600" />
                Super Admin Authorized
              </span>
            ) : canManageUsers ? (
              <span className="bg-blue-100 text-blue-800 border border-blue-200 text-[10px] font-bold px-2 py-0.5 rounded-full uppercase flex items-center gap-1">
                <Store className="w-3 h-3 text-blue-600" />
                Shop Admin — {currentShop?.name}
              </span>
            ) : null}
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            {isSuperAdmin
              ? APP_MODE_CONFIG.singleShopUiConversionEnabled
                ? `Single-shop authority & role-based access control for ${APP_MODE_CONFIG.primaryShopName} (${APP_MODE_CONFIG.primaryShopId})`
                : 'Multi-shop authority & role-based access control with Firebase Authentication (Super Admin Global Portal)'
              : `Shop Admin Portal: Managing staff and operations strictly for ${currentShop?.name}`}
          </p>
        </div>

        {/* Tab Switcher & Primary Action */}
        <div className="flex items-center gap-2.5">
          <div className="bg-slate-100 p-1 rounded-xl flex items-center border border-slate-200 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setActiveTab('users')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg transition-all ${
                activeTab === 'users'
                  ? 'bg-white text-slate-900 shadow-xs font-bold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Users className="w-3.5 h-3.5 text-blue-600" />
              <span>{isSuperAdmin ? 'Users & Roles' : 'Shop Staff'}</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('shops')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg transition-all ${
                activeTab === 'shops'
                  ? 'bg-white text-slate-900 shadow-xs font-bold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Building2 className="w-3.5 h-3.5 text-purple-600" />
              <span>
                {APP_MODE_CONFIG.singleShopUiConversionEnabled
                  ? 'Shop & License'
                  : isSuperAdmin
                  ? 'Manage Shops'
                  : 'Shop Details'}
              </span>
            </button>
            {canManageShops && (
              <button
                type="button"
                onClick={() => setActiveTab('plans')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg transition-all ${
                  activeTab === 'plans'
                    ? 'bg-white text-slate-900 shadow-xs font-bold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Layers className="w-3.5 h-3.5 text-indigo-600" />
                <span>Plans &amp; Features</span>
              </button>
            )}
          </div>

          {activeTab === 'users' && canManageRoles && (
            <button
              type="button"
              onClick={() => {
                const sid = storage.getActiveShopId();
                setCustomRolesModalShopId(sid === 'all' ? undefined : sid);
                setCustomRolesModalOpen(true);
              }}
              className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs shadow-sm transition-all cursor-pointer"
            >
              <UserCog className="w-4 h-4" />
              <span>Custom Roles</span>
            </button>
          )}

          {activeTab === 'users' && canManageUsers && (
            <button
              type="button"
              onClick={handleOpenAddModal}
              className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs shadow-sm transition-all cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Add User</span>
            </button>
          )}

          {!APP_MODE_CONFIG.singleShopUiConversionEnabled && activeTab === 'shops' && canManageShops && (
            <button
              type="button"
              onClick={handleOpenAddShop}
              className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs shadow-sm transition-all cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Add Shop Branch</span>
            </button>
          )}

          {isSuperAdmin && (
            <button
              type="button"
              onClick={handleRunDemoCleanup}
              className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs shadow-xs transition-all cursor-pointer border border-slate-200"
              title="Audit and remove confirmed demo staff accounts and test shops"
            >
              <RotateCcw className="w-3.5 h-3.5 text-slate-500" />
              <span>Demo Data Audit</span>
            </button>
          )}
        </div>
      </div>

      {/* Firebase Authentication & Shop Data Summary Card */}
      {(() => {
        const activeShopId = storage.getActiveShopId();
        const activeShop = storage.getActiveShop();
        const currentShopStats = storage.getShopStats(activeShopId);
        // Requirement 3: Ensure each shop sees strictly its own authenticated email and UID
        const signedInEmail = (isAuthenticated && firebaseUser?.email) || activeUser?.email || (isSuperAdmin ? 'gdrasel04@gmail.com' : (activeShop.id === activeUser?.shopId ? activeShop.adminEmail : 'None')) || 'None';
        const signedInUid = (isAuthenticated && firebaseUser?.uid) || (activeUser?.id || 'Authenticated');

        return (
          <div className="bg-white border border-slate-200 rounded-3xl p-5 shadow-xs space-y-4">
            {/* Top Bar: Connection Identity & Actions */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-orange-500/10 to-amber-500/10 text-orange-600 flex items-center justify-center border border-orange-200 shrink-0 shadow-2xs">
                  <Shield className="w-5 h-5 text-orange-600" />
                </div>
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="font-bold text-slate-900 text-sm">Firebase Cloud Connection &amp; Shop Summary</h3>
                    <span
                      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                        isAuthenticated
                          ? 'bg-emerald-50 text-emerald-800 border border-emerald-300'
                          : 'bg-slate-100 text-slate-600 border border-slate-200'
                      }`}
                    >
                      {isAuthenticated ? (
                        <>
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                          Connected
                        </>
                      ) : (
                        'Local Mode'
                      )}
                    </span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-purple-50 text-purple-800 border border-purple-200">
                      Shop:{' '}
                      {activeShop.id === 'all' && !APP_MODE_CONFIG.singleShopUiConversionEnabled
                        ? 'All Shops Overview'
                        : activeShop.id === 'all'
                        ? APP_MODE_CONFIG.primaryShopName
                        : activeShop.name || APP_MODE_CONFIG.primaryShopName}{' '}
                      ({activeShop.id === 'all' && APP_MODE_CONFIG.singleShopUiConversionEnabled
                        ? APP_MODE_CONFIG.primaryShopId
                        : activeShop.id})
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Central database sync for <strong className="font-mono text-slate-700">{firebaseConfig.projectId}</strong>
                  </p>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={handleTestCloudConnection}
                  disabled={testingCloud}
                  className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-bold shadow-xs transition-all flex items-center gap-2 cursor-pointer"
                  title="Test round-trip latency to Firebase Firestore"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${testingCloud ? 'animate-spin' : ''}`} />
                  <span>{testingCloud ? 'Testing...' : 'Test Cloud Connection'}</span>
                </button>

                {isAuthenticated ? (
                  <>
                    <button
                      type="button"
                      onClick={() => setAuthModalOpen(true)}
                      className="px-3 py-2 rounded-xl bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-semibold shadow-2xs transition-all cursor-pointer"
                    >
                      Auth Details
                    </button>
                    <button
                      type="button"
                      onClick={() => firebaseLogout()}
                      className="px-3 py-2 rounded-xl bg-rose-50 border border-rose-200 hover:bg-rose-100 text-rose-700 text-xs font-bold shadow-2xs transition-all flex items-center gap-1.5 cursor-pointer"
                      title="Sign out of Firebase Authentication"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>Sign Out</span>
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => setAuthModalOpen(true)}
                    className="px-3.5 py-2 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-bold shadow-xs transition-all flex items-center gap-1.5 cursor-pointer"
                  >
                    <KeyRound className="w-3.5 h-3.5" />
                    <span>Sign In with Firebase</span>
                  </button>
                )}
              </div>
            </div>

            {/* Shop Data Summary & Connection Diagnostic Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {/* Account & UID */}
              <div className="p-3.5 bg-slate-50 rounded-2xl border border-slate-200/80">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1">
                  <Mail className="w-3 h-3 text-slate-400" />
                  <span>Signed-in Shop Account</span>
                </div>
                <div className="font-mono font-bold text-xs text-slate-900 mt-1 truncate" title={signedInEmail}>
                  {signedInEmail}
                </div>
                <div className="text-[10px] text-slate-500 font-mono mt-0.5 truncate" title={`UID: ${signedInUid}`}>
                  UID: {signedInUid}
                </div>
              </div>

              {/* Total Item Count */}
              <div className="p-3.5 bg-purple-50/60 rounded-2xl border border-purple-200/80">
                <div className="text-[10px] font-bold uppercase tracking-wider text-purple-700 flex items-center gap-1">
                  <Package className="w-3 h-3 text-purple-600" />
                  <span>Inventory Items Count</span>
                </div>
                <div className="text-xl font-black text-purple-950 mt-0.5">
                  {currentShopStats.productsCount}
                </div>
                <div className="text-[10px] text-purple-700/80 mt-0.5">
                  Distinct product catalog records
                </div>
              </div>

              {/* Available Quantity / Units */}
              <div className="p-3.5 bg-blue-50/60 rounded-2xl border border-blue-200/80">
                <div className="text-[10px] font-bold uppercase tracking-wider text-blue-700 flex items-center gap-1">
                  <TrendingUp className="w-3 h-3 text-blue-600" />
                  <span>Total Available Units</span>
                </div>
                <div className="text-xl font-black text-blue-950 mt-0.5">
                  {currentShopStats.totalQuantity} <span className="text-xs font-bold text-blue-700">units</span>
                </div>
                <div className="text-[10px] text-blue-700/80 mt-0.5">
                  Physical quantity on hand in stock
                </div>
              </div>

              {/* Latest Cloud Connection Test */}
              <div className="p-3.5 bg-emerald-50/60 rounded-2xl border border-emerald-200/80">
                <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 flex items-center gap-1">
                  <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                  <span>Cloud Test &amp; Latency</span>
                </div>
                <div className="font-bold text-xs text-emerald-950 mt-1">
                  {cloudTestResult ? (
                    <span className="flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
                      <span>{cloudTestResult.latencyMs}ms Latency (Active)</span>
                    </span>
                  ) : (
                    <span className="text-slate-500 font-normal">Click &ldquo;Test Cloud Connection&rdquo;</span>
                  )}
                </div>
                <div className="text-[10px] text-emerald-800 font-mono mt-0.5 truncate" title={cloudTestResult?.timestamp || 'Not tested yet'}>
                  Last Test: {cloudTestResult?.timestamp || 'Not tested yet'}
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Alert / Notification Toast Banner */}
      {toast && (
        <div
          className={`p-3.5 rounded-2xl border flex items-center justify-between gap-3 text-xs animate-in fade-in slide-in-from-top-2 shadow-2xs ${
            toast.type === 'success'
              ? 'bg-emerald-50/90 border-emerald-300 text-emerald-900'
              : toast.type === 'error'
              ? 'bg-rose-50/90 border-rose-300 text-rose-900'
              : 'bg-blue-50/90 border-blue-300 text-blue-900'
          }`}
        >
          <div className="flex items-center gap-2.5">
            {toast.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : toast.type === 'error' ? (
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
            ) : (
              <Shield className="w-4 h-4 text-blue-600 shrink-0" />
            )}
            <span className="font-semibold">{toast.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="text-slate-400 hover:text-slate-600 font-bold px-1.5 py-0.5 rounded cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}

      {/* Switch active staff session bar */}
      <div className="bg-blue-50/70 border border-blue-200 p-4 rounded-2xl flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2">
          <UserCheck className="w-5 h-5 text-blue-600 shrink-0" />
          <div>
            <span className="font-bold text-slate-900">Current Active Session: </span>
            <span className="font-semibold text-blue-700">{activeUser.name}</span>{' '}
            {activeUser.email && (
              <span className="font-mono text-slate-600">({activeUser.email}) </span>
            )}
            <span className="text-slate-500 font-bold">[{getRoleLabel(activeUser)}]</span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-slate-600 font-medium">Switch Session:</span>
          <select
            value={activeUser.id}
            onChange={(e) => {
              const u = state.users.find((user) => user.id === e.target.value);
              if (u && u.active !== false) storage.setActiveUser(u.id);
            }}
            className="px-3 py-1.5 bg-white border border-slate-300 rounded-xl text-xs font-semibold cursor-pointer"
          >
            {(isSuperAdmin
              ? state.users
              : state.users.filter((u) => {
                  const uEmail = (u.email || '').trim().toLowerCase();
                  const isSuperAccount =
                    isSuperAdminEmail(uEmail) ||
                    u.shopId === 'all';
                  return !isSuperAccount && (u.shopId === activeUser.shopId || !u.shopId);
                })
            ).map((u) => {
              const isDisabled = u.active === false;
              return (
                <option key={u.id} value={u.id} disabled={isDisabled}>
                  {u.name} ({getRoleLabel(u)}){isDisabled ? ' — [Disabled]' : ''}
                </option>
              );
            })}
          </select>
        </div>
      </div>

      {/* TAB 1: USERS & ROLES */}
      {activeTab === 'users' && (
        <>
          {/* Staff Allowance Telemetry Strip for Current Shop */}
          {(() => {
            const activeShopId = storage.getActiveShopId();
            if (activeShopId === 'all' && isSuperAdmin) return null;
            const limitInfo = storage.getShopStaffLimitInfo(activeShopId);
            return (
              <div
                className={`p-4 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs ${
                  limitInfo.status === 'over_limit' || limitInfo.status === 'full'
                    ? 'bg-rose-50/80 border-rose-200 text-rose-900'
                    : limitInfo.status === 'unlimited'
                    ? 'bg-purple-50/70 border-purple-200 text-purple-950'
                    : 'bg-sky-50/70 border-sky-200 text-sky-950'
                }`}
              >
                <div className="flex items-start gap-3">
                  <div className="w-9 h-9 rounded-xl bg-white/80 border border-slate-200/80 flex items-center justify-center shrink-0">
                    <Users className="w-4 h-4 text-sky-700" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-bold text-sm">
                        Staff Allowance — {limitInfo.shopName}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                          limitInfo.status === 'over_limit' || limitInfo.status === 'full'
                            ? 'bg-rose-100 text-rose-800 border border-rose-300'
                            : limitInfo.status === 'unlimited'
                            ? 'bg-purple-100 text-purple-800 border border-purple-200'
                            : 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                        }`}
                      >
                        {limitInfo.statusLabel}
                      </span>
                    </div>
                    <p className="text-[11px] opacity-85 mt-0.5">
                      Active Staff Used:{' '}
                      <strong>
                        {limitInfo.activeStaffCount}
                        {limitInfo.isUnlimited ? ' (Unlimited)' : ` / ${limitInfo.maxStaff}`}
                      </strong>
                      {limitInfo.disabledStaffCount > 0 && (
                        <> • {limitInfo.disabledStaffCount} disabled (free slot)</>
                      )}
                      <> • {limitInfo.adminCount} Shop Admin (excluded from limit)</>
                    </p>
                    {!isSuperAdmin && limitInfo.isLimitReached && (
                      <p className="text-[11px] font-bold text-rose-700 mt-1">
                        {STAFF_LIMIT_EXCEEDED_MESSAGE}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {canManageShops && (
                    <button
                      type="button"
                      onClick={() => {
                        const target = shopBranches.find((b) => b.id === limitInfo.shopId);
                        if (target) setStaffLimitModalShop(target);
                      }}
                      className="px-3 py-1.5 rounded-xl bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 font-bold text-[11px] shadow-2xs cursor-pointer"
                    >
                      Edit Staff Limit
                    </button>
                  )}
                </div>
              </div>
            );
          })()}

          {/* Staff Table */}
          <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
            <div className="overflow-x-auto rounded-xl border border-slate-200">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                    <th className="p-3">User / Staff</th>
                    <th className="p-3">Email Address</th>
                    <th className="p-3">Assigned Role</th>
                    <th className="p-3">Assigned Branch</th>
                    <th className="p-3">Role Permissions Summary</th>
                    <th className="p-3 text-center">Status</th>
                    <th className="p-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {state.users.map((u) => {
                    const isProtectedSuperAdmin = isSuperAdminEmail(u.email);
                    const rolePerms = storage.getUserPermissions(u);
                    const isUserActive = u.active !== false;
                    const userShopIdForRoles = u.shopId && u.shopId !== 'all' ? u.shopId : 'branch_1';
                    const userShopCustomRoles = storage.getCustomRoles(userShopIdForRoles);

                    return (
                      <tr
                        key={u.id}
                        className={`transition-colors ${
                          !isUserActive
                            ? 'bg-slate-50/60 opacity-80 hover:bg-slate-100/50'
                            : 'hover:bg-slate-50/80'
                        }`}
                      >
                        <td className="p-3">
                          <div className="flex items-center gap-2.5">
                            <div
                              className={`w-7 h-7 rounded-full ${
                                avatarByRole[u.role] || u.avatarColor || 'bg-blue-600'
                              } text-white flex items-center justify-center font-bold text-xs shadow-2xs`}
                            >
                              {u.name.charAt(0)}
                            </div>
                            <div>
                              <div className="font-bold text-slate-900 flex items-center gap-1.5">
                                <span>{u.name}</span>
                                {isProtectedSuperAdmin && (
                                  <span className="text-[10px] text-purple-700 font-bold bg-purple-50 border border-purple-200 px-1.5 py-0.2 rounded">
                                    Owner
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-slate-400 font-mono">
                                @{u.username}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="p-3 font-mono text-[11px] text-slate-700">
                          {u.email || '—'}
                        </td>
                        <td className="p-3">
                          <div className="flex items-center gap-2 flex-wrap">
                            {getRoleBadge(u)}
                            {/* Super Admin and Shop Admin can assign roles / custom roles inline; non-admin staff can only adjust staff roles */}
                            {canManageUsers && !isProtectedSuperAdmin && (canAssignAdminRole || u.role !== 'admin') && (
                              <select
                                aria-label={`Change role for ${u.name}`}
                                value={encodeRoleChoice(u)}
                                onChange={(e) => {
                                  const decoded = decodeRoleChoice(e.target.value, userShopIdForRoles);
                                  if (!canAssignAdminRole && (decoded.role === 'admin' || decoded.role === 'super_admin')) {
                                    setToast({
                                      message: 'Only Super Admin or Shop Admin can assign the Shop Admin role.',
                                      type: 'error',
                                    });
                                    return;
                                  }
                                  try {
                                    storage.updateStaff(u.id, {
                                      role: decoded.role,
                                      rolePresetId: decoded.rolePresetId,
                                      customRoleId: decoded.customRoleId,
                                      customRoleName: decoded.customRoleName,
                                      avatarColor: avatarByRole[decoded.role] || u.avatarColor || 'bg-blue-600',
                                    });
                                    if (u.id) {
                                      saveUserToCloud(
                                        {
                                          id: u.id,
                                          name: u.name,
                                          username: u.username,
                                          email: u.email,
                                          role: decoded.role,
                                          rolePresetId: decoded.rolePresetId,
                                          customRoleId: decoded.customRoleId,
                                          customRoleName: decoded.customRoleName,
                                          phone: u.phone || '',
                                          active: u.active !== false,
                                          avatarColor: avatarByRole[decoded.role] || u.avatarColor || 'bg-blue-600',
                                          shopId: u.shopId,
                                        },
                                        u.id
                                      ).catch((err) => console.warn('saveUserToCloud role change note:', err));
                                    }
                                    setToast({
                                      message: `Role for ${u.name} updated to ${getRoleLabel({
                                        ...u,
                                        role: decoded.role,
                                        rolePresetId: decoded.rolePresetId,
                                        customRoleId: decoded.customRoleId,
                                        customRoleName: decoded.customRoleName,
                                      })}.`,
                                      type: 'success',
                                    });
                                  } catch (err: any) {
                                    setToast({
                                      message: err?.message || STAFF_LIMIT_EXCEEDED_MESSAGE,
                                      type: 'error',
                                    });
                                  }
                                }}
                                className="px-2 py-1 bg-white border border-slate-200 rounded-lg text-[11px] font-semibold text-slate-700 focus:outline-hidden focus:border-blue-600 cursor-pointer max-w-[170px]"
                              >
                                {canAssignAdminRole && (
                                  <option value="admin">Shop Admin (Owner)</option>
                                )}
                                <optgroup label="Standard Presets">
                                  {STAFF_ROLE_PRESETS.map((p) => (
                                    <option key={p.presetId} value={`preset:${p.presetId}`}>
                                      {p.name}
                                    </option>
                                  ))}
                                </optgroup>
                                {userShopCustomRoles.length > 0 && (
                                  <optgroup label="Custom Roles">
                                    {userShopCustomRoles.map((cr) => (
                                      <option key={cr.id} value={`custom:${cr.id}`}>
                                        ★ {cr.name}
                                      </option>
                                    ))}
                                  </optgroup>
                                )}
                              </select>
                            )}
                          </div>
                        </td>
                        <td className="p-3">
                          {u.shopId === 'all' || u.role === 'super_admin' ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-purple-100 text-purple-800 border border-purple-200">
                              <Globe className="w-3 h-3 text-purple-600" />
                              All Branches (Global)
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 text-slate-700 border border-slate-200">
                              <Store className="w-3 h-3 text-slate-500" />
                              {shopBranches.find((b) => b.id === u.shopId)?.name || 'Main Branch'}
                            </span>
                          )}
                        </td>
                        <td className="p-3 text-[11px] text-slate-600 max-w-xs leading-snug">
                          {rolePerms.summary}
                        </td>
                        <td className="p-3 text-center">
                          <div className="flex flex-col items-center gap-1.5">
                            <span
                              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                                isUserActive
                                  ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                                  : 'bg-rose-100 text-rose-800 border border-rose-200'
                              }`}
                            >
                              <span
                                className={`w-1.5 h-1.5 rounded-full ${
                                  isUserActive ? 'bg-emerald-500 animate-pulse' : 'bg-rose-500'
                                }`}
                              ></span>
                              <span>{isUserActive ? 'Active' : 'Disabled'}</span>
                            </span>

                            {canManageUsers && (
                              isProtectedSuperAdmin ? (
                                <span
                                  title="Owner Super Admin account cannot be disabled"
                                  className="text-[10px] text-slate-400 flex items-center gap-0.5"
                                >
                                  <Lock className="w-2.5 h-2.5 text-slate-400" />
                                  <span>Owner</span>
                                </span>
                              ) : (canAssignAdminRole || u.role !== 'admin') ? (
                                <button
                                  type="button"
                                  onClick={() => handleToggleStatus(u)}
                                  title={isUserActive ? 'Disable user account' : 'Enable user account'}
                                  className={`px-2 py-0.5 rounded-md text-[10px] font-semibold transition-colors cursor-pointer flex items-center gap-1 ${
                                    isUserActive
                                      ? 'border border-slate-200 text-slate-600 hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200'
                                      : 'border border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                                  }`}
                                >
                                  <Power className="w-2.5 h-2.5" />
                                  <span>{isUserActive ? 'Disable' : 'Enable'}</span>
                                </button>
                              ) : null
                            )}
                          </div>
                        </td>
                        <td className="p-3 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            {/* Send Password Reset via Firebase */}
                            {canManageUsers && !isProtectedSuperAdmin && (canAssignAdminRole || u.role !== 'admin') && u.email && (
                              <button
                                type="button"
                                onClick={() => handleSendPasswordReset(u.email, u.name)}
                                disabled={resetSendingEmail === u.email}
                                title="Send Firebase Password Reset Email"
                                className="inline-flex items-center gap-1 px-2.5 py-1 bg-amber-50 hover:bg-amber-100 text-amber-800 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer border border-amber-200/70"
                              >
                                {resetSendingEmail === u.email ? (
                                  <RefreshCw className="w-3 h-3 animate-spin text-amber-700" />
                                ) : (
                                  <KeyRound className="w-3 h-3 text-amber-700" />
                                )}
                                <span className="hidden xl:inline">Reset PW</span>
                              </button>
                            )}

                            {/* Edit User */}
                            {canManageUsers && (canAssignAdminRole || (!isProtectedSuperAdmin && u.role !== 'admin')) && (
                              <button
                                type="button"
                                onClick={() => handleOpenEditModal(u)}
                                title="Edit User"
                                className="inline-flex items-center gap-1 px-2.5 py-1 bg-blue-50 hover:bg-blue-100 text-blue-700 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer border border-blue-200/70"
                              >
                                <Edit2 className="w-3 h-3" />
                                <span>Edit</span>
                              </button>
                            )}

                            {/* Login As (Disabled if account is inactive or cross-shop/super admin; only Super Admin or Shop Admin can switch) */}
                            {(!isSuperAdmin && (activeUser.role !== 'admin' || u.role === 'super_admin' || isProtectedSuperAdmin || (u.shopId && u.shopId !== activeUser.shopId))) ? null : (
                              <button
                                type="button"
                                disabled={!isUserActive}
                                onClick={() => {
                                  if (isUserActive) storage.setActiveUser(u.id);
                                }}
                                title={
                                  !isUserActive
                                    ? 'Disabled accounts cannot be set as active session'
                                    : 'Switch active session to this user'
                                }
                                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors ${
                                  !isUserActive
                                    ? 'bg-slate-100 text-slate-400 cursor-not-allowed opacity-60'
                                    : 'bg-slate-100 hover:bg-blue-50 hover:text-blue-700 text-slate-700 cursor-pointer'
                                }`}
                              >
                                Login As
                              </button>
                            )}

                            {/* Remove User with Confirmation Dialog */}
                            {canManageUsers && !isProtectedSuperAdmin && (canAssignAdminRole || u.role !== 'admin') && state.users.length > 1 && (
                              <button
                                type="button"
                                onClick={() => setDeleteConfirmUser(u)}
                                title="Remove User"
                                className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Permissions Matrix Reference */}
          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-3">
            <h3 className="font-bold text-sm text-slate-900 flex items-center gap-2">
              <Shield className="w-4 h-4 text-purple-600" />
              <span>Role Permissions Matrix</span>
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
              <div className="p-3 rounded-xl border border-purple-200 bg-purple-50/50">
                <div className="font-bold text-purple-900 mb-1 flex items-center gap-1">
                  <Shield className="w-3.5 h-3.5 text-purple-700" />
                  <span>Super Admin</span>
                </div>
                <p className="text-slate-600 text-[11px] leading-relaxed">
                  Supreme authority. Full control over users, role definitions, multi-shop branches, system settings, financials, invoices, and cloud database.
                </p>
              </div>
              <div className="p-3 rounded-xl border border-blue-100 bg-blue-50/30">
                <div className="font-bold text-blue-900 mb-1">Admin</div>
                <p className="text-slate-600 text-[11px] leading-relaxed">
                  Store administrator. Manages day-to-day staff, reports, inventory, sales, customer ledgers, and operational settings.
                </p>
              </div>
              <div className="p-3 rounded-xl border border-emerald-100 bg-emerald-50/30">
                <div className="font-bold text-emerald-900 mb-1">Manager</div>
                <p className="text-slate-600 text-[11px] leading-relaxed">
                  Store manager. Manages stock adjustments, supplier purchases, customer dues collection, and sales auditing.
                </p>
              </div>
              <div className="p-3 rounded-xl border border-slate-200 bg-slate-50">
                <div className="font-bold text-slate-900 mb-1">Cashier</div>
                <p className="text-slate-600 text-[11px] leading-relaxed">
                  Front-counter checkout, thermal receipt printing, BenefitPay collection, and new customer registration.
                </p>
              </div>
              <div className="p-3 rounded-xl border border-amber-100 bg-amber-50/30">
                <div className="font-bold text-amber-900 mb-1">Technical</div>
                <p className="text-slate-600 text-[11px] leading-relaxed">
                  Dedicated repair workshop access, hardware diagnostics, passcode records, spare parts usage, and claim slips.
                </p>
              </div>
            </div>
          </div>

          {/* Shop-Scoped Custom Staff Roles Summary Section */}
          {canManageRoles && (() => {
            const scopedCustomRoles = storage.getCustomRoles();
            return (
              <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h3 className="font-bold text-sm text-slate-900 flex items-center gap-2">
                      <UserCog className="w-4 h-4 text-violet-600" />
                      <span>Custom Staff Roles ({scopedCustomRoles.length})</span>
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Shop-isolated custom roles with tailored modules, tabs, CRUD actions, and sensitive permissions
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const sid = storage.getActiveShopId();
                      setCustomRolesModalShopId(sid === 'all' ? undefined : sid);
                      setCustomRolesModalOpen(true);
                    }}
                    className="px-3.5 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 text-white font-bold text-xs flex items-center gap-1.5 shadow-2xs cursor-pointer w-fit"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Manage Custom Roles</span>
                  </button>
                </div>

                {scopedCustomRoles.length === 0 ? (
                  <div className="p-4 rounded-xl bg-slate-50 border border-dashed border-slate-200 text-xs text-slate-500">
                    No custom roles defined yet. Click &ldquo;Manage Custom Roles&rdquo; to create custom permission templates for this shop.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
                    {scopedCustomRoles.map((cr) => {
                      const assignedCount = state.users.filter(
                        (u) => u.customRoleId === cr.id && u.shopId === cr.shopId
                      ).length;
                      const shopTitle = shopBranches.find((b) => b.id === cr.shopId)?.name || cr.shopId;
                      return (
                        <div
                          key={cr.id}
                          className="p-3.5 rounded-xl border border-violet-200/80 bg-violet-50/30 space-y-1.5"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="font-bold text-slate-900">{cr.name}</div>
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-violet-100 text-violet-800 shrink-0">
                              {assignedCount} Staff
                            </span>
                          </div>
                          {cr.description && (
                            <p className="text-[11px] text-slate-600 line-clamp-2">{cr.description}</p>
                          )}
                          <div className="flex flex-wrap gap-1 pt-1 text-[10px] font-semibold">
                            {isSuperAdmin && (
                              <span className="px-1.5 py-0.5 rounded bg-white border border-slate-200 text-slate-600">
                                {shopTitle}
                              </span>
                            )}
                            <span className="px-1.5 py-0.5 rounded bg-white border border-slate-200 text-slate-700">
                              {cr.allowedModules.length} Modules
                            </span>
                            {cr.special.viewProfitAndCost && (
                              <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800">
                                Profit &amp; Cost
                              </span>
                            )}
                            {cr.special.editProductPricesAndStock && (
                              <span className="px-1.5 py-0.5 rounded bg-sky-100 text-sky-800">
                                Prices &amp; Stock
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })()}
        </>
      )}

      {/* TAB 2: SHOP & BRANCH MANAGEMENT (Super Admin) */}
      {activeTab === 'shops' && (
        <div className="space-y-4">
          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
              <div>
                <h3 className="font-bold text-sm text-slate-900 flex items-center gap-2">
                  <Store className="w-4 h-4 text-purple-600" />
                  <span>
                    {APP_MODE_CONFIG.singleShopUiConversionEnabled
                      ? `${APP_MODE_CONFIG.primaryShopName} — Store Configuration`
                      : 'Active Shop Branches & Locations'}
                  </span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {isSuperAdmin
                    ? APP_MODE_CONFIG.singleShopUiConversionEnabled
                      ? 'Configure store location, contact numbers, CR/VAT registration, subscription plan, license, and staff limits'
                      : 'Configure branch locations, contact numbers, and commercial registrations'
                    : `View branch configuration and live operational statistics for ${currentShop?.name}`}
                </p>
              </div>
                {!APP_MODE_CONFIG.singleShopUiConversionEnabled && canManageShops && (
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="px-2.5 py-1.5 rounded-xl bg-purple-50 text-purple-800 border border-purple-200 text-xs font-bold">
                      Primary + {getExtraShopSlotAllocations(shopBranches).extraBranches.length} / {APP_MODE_CONFIG.maxExtraShopSlots || 10} Extra Slots Used
                    </span>
                    <button
                      type="button"
                      onClick={() => handleOpenAddShop()}
                      className="px-3.5 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs transition-all cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Create Shop Slot</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Shop Admin Scope Banner OR Super Admin Global Network Banner */}
              {!isSuperAdmin ? (
                <div className="p-4 rounded-2xl bg-gradient-to-r from-blue-900 to-indigo-900 text-white shadow-md flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center border border-white/20 shrink-0">
                      <Store className="w-5 h-5 text-blue-200" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <h4 className="font-bold text-sm text-white">{currentShop?.name || 'Local Store Branch'}</h4>
                        <span className="bg-emerald-500/20 text-emerald-300 border border-emerald-400/40 text-[10px] font-bold px-2 py-0.5 rounded-full flex items-center gap-1">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400"></span>
                          Shop Admin Scope
                        </span>
                      </div>
                      <p className="text-xs text-blue-200/80 mt-0.5">
                        You have administrative access to manage staff and operational accounts strictly for this shop branch. Data and inventory remain isolated.
                      </p>
                    </div>
                  </div>
                  <div className="text-xs text-blue-200 font-medium">
                    Branch ID: <span className="font-mono text-white font-bold">{currentShop?.id || '—'}</span>
                  </div>
                </div>
              ) : APP_MODE_CONFIG.singleShopUiConversionEnabled ? (
                <div className="p-4 rounded-2xl bg-gradient-to-r from-purple-900 to-indigo-900 text-white shadow-md flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center border border-white/20 shrink-0">
                      <Store className="w-5 h-5 text-purple-200" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <h4 className="font-bold text-sm text-white">{APP_MODE_CONFIG.primaryShopName}</h4>
                        <span className="bg-emerald-500/20 text-emerald-300 border border-emerald-400/40 text-[10px] font-bold px-2 py-0.5 rounded-full flex items-center gap-1">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
                          Active Single-Shop Mode
                        </span>
                      </div>
                      <p className="text-xs text-purple-200/80 mt-0.5">
                        Dedicated independent store configuration with full inventory, POS, repairs, accounting, custom roles, and subscription governance.
                      </p>
                    </div>
                  </div>
                  <div className="text-xs text-purple-200 font-medium shrink-0">
                    Shop ID: <span className="font-mono text-white font-bold">{APP_MODE_CONFIG.primaryShopId}</span>
                  </div>
                </div>
              ) : (
                <div className="p-4 rounded-2xl bg-gradient-to-r from-purple-900 to-indigo-900 text-white shadow-md flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center border border-white/20 shrink-0">
                      <Globe className="w-5 h-5 text-purple-200" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <h4 className="font-bold text-sm text-white">Consolidated Multi-Shop Network</h4>
                        {storage.getActiveShopId() === 'all' && (
                          <span className="bg-emerald-500/20 text-emerald-300 border border-emerald-400/40 text-[10px] font-bold px-2 py-0.5 rounded-full flex items-center gap-1">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
                            Global Overview Active
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-purple-200/80 mt-0.5">
                        Each shop branch maintains complete independent inventory, sales, customers, and financial records. Super Admin has unrestricted access.
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {storage.getActiveShopId() === 'all' ? (
                      <span className="px-3 py-1.5 rounded-xl bg-white/10 border border-white/20 text-xs font-semibold text-purple-100 flex items-center gap-1.5">
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                        <span>Viewing All Shops</span>
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => storage.setActiveShop('all')}
                        className="px-3.5 py-1.5 rounded-xl bg-white text-purple-900 hover:bg-purple-50 text-xs font-bold transition-all shadow-xs cursor-pointer flex items-center gap-1.5"
                      >
                        <Globe className="w-3.5 h-3.5 text-purple-600" />
                        <span>Switch to All-Shops Overview</span>
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Shop Admin Read-Only License Card OR Super Admin License Dashboard */}
              {!isSuperAdmin ? (
                <ReadOnlyShopLicenseCard shop={currentShop} />
              ) : (
                (() => {
                  const licenseRows = visibleBranches.map((branch) => ({
                    branch,
                    info: resolveShopLicenseInfo(branch),
                  }));
                  const counts = {
                    total: licenseRows.length,
                    active: licenseRows.filter((r) => r.info.status === 'active').length,
                    expiring: licenseRows.filter((r) => r.info.status === 'expiring_soon').length,
                    expired: licenseRows.filter((r) => r.info.status === 'expired').length,
                    unlimited: licenseRows.filter((r) => r.info.status === 'unlimited').length,
                    suspended: licenseRows.filter((r) => r.info.status === 'suspended').length,
                  };
                  return (
                    <div className="space-y-4">
                      {/* License Status Summary Counters */}
                      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                        <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                          <div className="text-[10px] font-bold uppercase text-slate-400">Total Shops</div>
                          <div className="text-lg font-black text-slate-900 mt-0.5">{counts.total}</div>
                        </div>
                        <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200">
                          <div className="text-[10px] font-bold uppercase text-emerald-700">Active</div>
                          <div className="text-lg font-black text-emerald-900 mt-0.5">{counts.active}</div>
                        </div>
                        <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200">
                          <div className="text-[10px] font-bold uppercase text-amber-700">Expiring Soon</div>
                          <div className="text-lg font-black text-amber-900 mt-0.5">{counts.expiring}</div>
                        </div>
                        <div className="p-3 rounded-xl bg-rose-50/70 border border-rose-200">
                          <div className="text-[10px] font-bold uppercase text-rose-700">Expired</div>
                          <div className="text-lg font-black text-rose-900 mt-0.5">{counts.expired}</div>
                        </div>
                        <div className="p-3 rounded-xl bg-purple-50/70 border border-purple-200">
                          <div className="text-[10px] font-bold uppercase text-purple-700">Unlimited</div>
                          <div className="text-lg font-black text-purple-900 mt-0.5">{counts.unlimited}</div>
                        </div>
                        <div className="p-3 rounded-xl bg-slate-100 border border-slate-300">
                          <div className="text-[10px] font-bold uppercase text-slate-600">Suspended</div>
                          <div className="text-lg font-black text-slate-800 mt-0.5">{counts.suspended}</div>
                        </div>
                      </div>

                      {/* Super Admin License Dashboard Table */}
                      <div className="rounded-2xl border border-slate-200 overflow-hidden bg-white">
                        <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <ShieldCheck className="w-4 h-4 text-indigo-600" />
                            <h4 className="font-bold text-xs sm:text-sm text-slate-900">
                              Shop License &amp; Subscription Dashboard
                            </h4>
                          </div>
                          <span className="text-[11px] text-slate-500">
                            Independent per-shop duration, expiry &amp; renewal controls
                          </span>
                        </div>
                        <div className="overflow-x-auto">
                          <table className="w-full text-left text-xs">
                            <thead className="bg-slate-50/80 text-[10px] uppercase tracking-wider text-slate-500 border-b border-slate-200">
                              <tr>
                                <th className="px-3.5 py-2.5 font-bold">Shop Name</th>
                                <th className="px-3 py-2.5 font-bold">Plan &amp; Overrides</th>
                                <th className="px-3 py-2.5 font-bold">License Type</th>
                                <th className="px-3 py-2.5 font-bold">Start Date</th>
                                <th className="px-3 py-2.5 font-bold">Expiry Date</th>
                                <th className="px-3 py-2.5 font-bold">Total Duration</th>
                                <th className="px-3 py-2.5 font-bold">Remaining Days</th>
                                <th className="px-3 py-2.5 font-bold">Status</th>
                                <th className="px-3.5 py-2.5 font-bold text-right">License &amp; Feature Actions</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {licenseRows.map(({ branch, info }) => {
                                const overrideSummary = storage.getShopOverrideSummary(branch);
                                return (
                                <tr key={`lic_${branch.id}`} className="hover:bg-slate-50/80 transition-colors">
                                  <td className="px-3.5 py-3">
                                    <div className="font-bold text-slate-900 flex items-center gap-1.5">
                                      <span>{branch.name}</span>
                                      {branch.isMain && (
                                        <span className="text-[9px] font-bold uppercase px-1.5 py-0.5 rounded bg-purple-100 text-purple-800">
                                          Main
                                        </span>
                                      )}
                                    </div>
                                    <div className="text-[10px] font-mono text-slate-400">{branch.id}</div>
                                  </td>
                                  <td className="px-3 py-3">
                                    <div className="flex flex-col gap-1">
                                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-800 border border-indigo-200 font-bold text-[10px] w-fit">
                                        {overrideSummary.planName}
                                      </span>
                                      {overrideSummary.activeOverridesCount > 0 && (
                                        <span className="text-[10px] font-semibold text-amber-700">
                                          {overrideSummary.activeOverridesCount} custom ({overrideSummary.enabledOverridesCount}+ / {overrideSummary.disabledOverridesCount}-)
                                        </span>
                                      )}
                                    </div>
                                  </td>
                                  <td className="px-3 py-3 font-semibold text-slate-800">
                                    {info.licenseTypeLabel}
                                  </td>
                                  <td className="px-3 py-3 font-mono text-[11px] text-slate-700">
                                    {info.startDate ? formatLicenseDateDisplay(info.startDate) : 'N/A'}
                                  </td>
                                  <td className="px-3 py-3 font-mono text-[11px] font-semibold text-slate-800">
                                    {info.isUnlimited ? 'Unlimited' : formatLicenseDateDisplay(info.expiryDate)}
                                  </td>
                                  <td className="px-3 py-3 font-semibold text-slate-700">
                                    {info.totalDurationLabel}
                                  </td>
                                  <td className="px-3 py-3 font-bold">
                                    <span
                                      className={
                                        info.status === 'expired'
                                          ? 'text-rose-700'
                                          : info.status === 'expiring_soon'
                                          ? 'text-amber-700'
                                          : info.status === 'unlimited'
                                          ? 'text-purple-700'
                                          : info.status === 'suspended'
                                          ? 'text-slate-600'
                                          : 'text-emerald-700'
                                      }
                                    >
                                      {info.remainingDaysLabel}
                                    </span>
                                  </td>
                                  <td className="px-3 py-3">
                                    <LicenseStatusBadge status={info.status} label={info.statusLabel} />
                                  </td>
                                  <td className="px-3.5 py-3">
                                    <div className="flex items-center justify-end gap-1 flex-wrap">
                                      <button
                                        type="button"
                                        onClick={() => setLicenseModalTarget({ shop: branch, mode: 'edit' })}
                                        className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-[11px] cursor-pointer flex items-center gap-1"
                                        title="Edit License"
                                      >
                                        <Edit2 className="w-3 h-3" />
                                        <span>Edit</span>
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setLicenseModalTarget({ shop: branch, mode: 'extend' })}
                                        className="px-2 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 font-semibold text-[11px] cursor-pointer flex items-center gap-1"
                                        title="Extend License"
                                      >
                                        <PlusCircle className="w-3 h-3" />
                                        <span>Extend</span>
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setLicenseModalTarget({ shop: branch, mode: 'renew' })}
                                        className="px-2 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 font-semibold text-[11px] cursor-pointer flex items-center gap-1"
                                        title="Renew License"
                                      >
                                        <RefreshCw className="w-3 h-3" />
                                        <span>Renew</span>
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setLicenseModalTarget({ shop: branch, mode: 'change_expiry' })}
                                        className="px-2 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 font-semibold text-[11px] cursor-pointer flex items-center gap-1"
                                        title="Change Expiry Date"
                                      >
                                        <Calendar className="w-3 h-3" />
                                        <span>Expiry</span>
                                      </button>
                                      {!branch.isMain && (
                                        info.isSuspended ? (
                                          <button
                                            type="button"
                                            onClick={() => handleSuspendOrReactivateLicense(branch, false)}
                                            className="px-2 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] cursor-pointer flex items-center gap-1"
                                            title="Reactivate Shop"
                                          >
                                            <PlayCircle className="w-3 h-3" />
                                            <span>Reactivate</span>
                                          </button>
                                        ) : (
                                          <button
                                            type="button"
                                            onClick={() => handleSuspendOrReactivateLicense(branch, true)}
                                            className="px-2 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-semibold text-[11px] cursor-pointer flex items-center gap-1"
                                            title="Suspend Shop"
                                          >
                                            <PauseCircle className="w-3 h-3" />
                                            <span>Suspend</span>
                                          </button>
                                        )
                                      )}
                                      <button
                                          type="button"
                                          onClick={() => setCustomFeaturesModalShop(branch)}
                                          className="px-2 py-1 rounded-lg bg-purple-50 hover:bg-purple-100 text-purple-800 border border-purple-200 font-semibold text-[11px] cursor-pointer flex items-center gap-1"
                                          title="Manage Custom Feature Overrides"
                                        >
                                          <Sliders className="w-3 h-3" />
                                          <span>Features</span>
                                        </button>
                                      </div>
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      </div>

                      {/* Super Admin Staff Account Limits Dashboard Table */}
                      <div className="rounded-2xl border border-slate-200 overflow-hidden bg-white">
                        <div className="px-4 py-3 bg-sky-50/80 border-b border-slate-200 flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <Users className="w-4 h-4 text-sky-600" />
                            <h4 className="font-bold text-xs sm:text-sm text-slate-900">
                              Staff Account Limits Dashboard
                            </h4>
                          </div>
                          <span className="text-[11px] text-slate-500">
                            Super Admin per-shop active staff allowance (Shop Admin excluded)
                          </span>
                        </div>
                        <div className="overflow-x-auto">
                          <table className="w-full text-left text-xs">
                            <thead className="bg-slate-50/80 text-[10px] uppercase tracking-wider text-slate-500 border-b border-slate-200">
                              <tr>
                                <th className="px-3.5 py-2.5 font-bold">Shop Name</th>
                                <th className="px-3 py-2.5 font-bold">Maximum Staff</th>
                                <th className="px-3 py-2.5 font-bold">Active Staff</th>
                                <th className="px-3 py-2.5 font-bold">Available Staff Slots</th>
                                <th className="px-3 py-2.5 font-bold">Staff Limit Status</th>
                                <th className="px-3.5 py-2.5 font-bold text-right">Actions</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {visibleBranches.map((branch) => {
                                const limitInfo = resolveShopStaffLimitInfo(branch, state.users || []);
                                return (
                                  <tr key={`slimit_${branch.id}`} className="hover:bg-slate-50/80 transition-colors">
                                    <td className="px-3.5 py-3">
                                      <div className="font-bold text-slate-900">{branch.name}</div>
                                      <div className="text-[10px] text-slate-400 font-mono">
                                        {branch.id} • {limitInfo.adminCount} Admin (Excl.)
                                      </div>
                                    </td>
                                    <td className="px-3 py-3 font-bold text-slate-800">
                                      {limitInfo.isUnlimited ? (
                                        <span className="inline-flex items-center gap-1 text-purple-700">
                                          <InfinityIcon className="w-3.5 h-3.5" />
                                          <span>Unlimited</span>
                                        </span>
                                      ) : (
                                        limitInfo.limitDisplayLabel
                                      )}
                                    </td>
                                    <td className="px-3 py-3 font-bold text-slate-900">
                                      {limitInfo.activeStaffCount}
                                      {limitInfo.disabledStaffCount > 0 && (
                                        <span className="text-[10px] font-normal text-slate-400 ml-1">
                                          ({limitInfo.disabledStaffCount} off)
                                        </span>
                                      )}
                                    </td>
                                    <td className="px-3 py-3 font-bold text-sky-700">
                                      {limitInfo.isUnlimited ? 'Unlimited' : limitInfo.availableSlots}
                                    </td>
                                    <td className="px-3 py-3">
                                      <span
                                        className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                                          limitInfo.status === 'over_limit'
                                            ? 'bg-rose-100 text-rose-800 border border-rose-200'
                                            : limitInfo.status === 'full'
                                            ? 'bg-amber-100 text-amber-800 border border-amber-200'
                                            : limitInfo.status === 'unlimited'
                                            ? 'bg-purple-100 text-purple-800 border border-purple-200'
                                            : 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                                        }`}
                                      >
                                        {limitInfo.status === 'full'
                                          ? 'Limit Reached'
                                          : limitInfo.status === 'over_limit'
                                          ? 'Over Limit'
                                          : limitInfo.status === 'unlimited'
                                          ? 'Unlimited'
                                          : 'Available'}
                                      </span>
                                    </td>
                                    <td className="px-3.5 py-3 text-right">
                                      <button
                                        type="button"
                                        onClick={() => setStaffLimitModalShop(branch)}
                                        className="px-2.5 py-1 rounded-lg bg-sky-50 hover:bg-sky-100 text-sky-800 border border-sky-200 font-bold text-[11px] cursor-pointer inline-flex items-center gap-1"
                                      >
                                        <Edit2 className="w-3 h-3" />
                                        <span>Edit Staff Limit</span>
                                      </button>
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    </div>
                  );
                })()
              )}

              {(() => {
                const renderShopCard = (branch: ShopBranch, slotLabel?: string) => {
                  const stats = storage.getShopStats(branch.id);
                  const branchLicInfo = resolveShopLicenseInfo(branch);
                  const staffLimitInfo = resolveShopStaffLimitInfo(branch, state.users || []);
                  const isCurrentActive = storage.getActiveShopId() === branch.id;
                  const branchLogo = branch.logo || branch.logoUrl || branch.settings?.logoUrl || branch.settings?.logo;
                  const adminEmail =
                    branch.adminEmail ||
                    (branch.isMain ? 'gdrasel04@gmail.com' : undefined) ||
                    (state.users || []).find(
                      (u) =>
                        (u.shopId === branch.id || (!u.shopId && branch.isMain)) &&
                        (u.role === 'admin' || u.role === 'manager')
                    )?.email;

                  return (
                    <div
                      key={branch.id}
                      className={`p-4 rounded-xl border transition-all ${
                        isCurrentActive
                          ? 'border-purple-400 bg-purple-50/30 shadow-xs ring-1 ring-purple-300'
                          : branch.isMain
                          ? 'border-purple-300 bg-purple-50/15'
                          : 'border-slate-200 bg-white hover:border-slate-300'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-3 flex-1 min-w-0">
                          {branchLogo ? (
                            <img
                              src={branchLogo}
                              alt={branch.name || 'Default Shop'}
                              className="w-12 h-12 rounded-xl object-contain border border-slate-200 bg-white p-1 shrink-0 shadow-xs"
                            />
                          ) : (
                            <div className="w-12 h-12 rounded-xl bg-purple-100 border border-purple-200 text-purple-700 flex items-center justify-center font-bold shrink-0 shadow-xs">
                              <Store className="w-6 h-6 text-purple-600" />
                            </div>
                          )}

                          <div className="space-y-1.5 flex-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              {slotLabel && (
                                <span className="bg-slate-900 text-white text-[10px] font-bold px-2 py-0.5 rounded-full uppercase">
                                  {slotLabel}
                                </span>
                              )}
                              <h4 className="font-bold text-slate-900 text-sm truncate" title={branch.name || 'Unconfigured Default Shop'}>
                                {branch.name || 'Unconfigured Default Shop'}
                              </h4>
                              {branch.isMain && (
                                <span className="bg-purple-100 text-purple-800 text-[10px] font-bold px-2 py-0.5 rounded-full uppercase">
                                  Primary Shop (HQ)
                                </span>
                              )}
                              {branch.active !== false ? (
                                <span className="bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold px-2 py-0.5 rounded-full flex items-center gap-1">
                                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span> Active
                                </span>
                              ) : (
                                <span className="bg-rose-50 text-rose-700 border border-rose-200 text-[10px] font-bold px-2 py-0.5 rounded-full flex items-center gap-1">
                                  <span className="w-1.5 h-1.5 rounded-full bg-rose-500"></span> Deactivated
                                </span>
                              )}
                              {isCurrentActive && (
                                <span className="bg-purple-100 text-purple-800 border border-purple-300 text-[10px] font-bold px-2 py-0.5 rounded-full flex items-center gap-1">
                                  <span className="w-1.5 h-1.5 rounded-full bg-purple-600 animate-pulse"></span>
                                  Active Context
                                </span>
                              )}
                            </div>

                            <div className="flex items-start gap-1.5 text-xs text-slate-600">
                              <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                              <span className="line-clamp-1">{branch.location || 'No address registered'}</span>
                            </div>

                            <div className="flex items-center gap-3 text-xs text-slate-500 flex-wrap">
                              {branch.phone && (
                                <div className="flex items-center gap-1">
                                  <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                  <span>{branch.phone}</span>
                                </div>
                              )}
                              {branch.email && (
                                <div className="flex items-center gap-1">
                                  <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                  <span>{branch.email}</span>
                                </div>
                              )}
                            </div>

                            {(branch.crNumber || branch.vatNumber) && (
                              <div className="text-[11px] font-mono text-slate-600 flex items-center gap-2 flex-wrap">
                                {branch.crNumber && (
                                  <span>CR: <strong className="font-semibold text-slate-700">{branch.crNumber}</strong></span>
                                )}
                                {branch.crNumber && branch.vatNumber && <span>•</span>}
                                {branch.vatNumber && (
                                  <span>VAT: <strong className="font-semibold text-slate-700">{branch.vatNumber}</strong></span>
                                )}
                              </div>
                            )}

                            {adminEmail && (
                              <div className="pt-0.5">
                                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-purple-50 text-purple-800 border border-purple-200 text-[11px] font-medium">
                                  <Shield className="w-3 h-3 text-purple-600 shrink-0" />
                                  <span>Admin: <strong className="font-mono font-semibold">{adminEmail}</strong></span>
                                </span>
                              </div>
                            )}

                            <div className="pt-1 flex items-center gap-2 flex-wrap text-[11px]">
                              <LicenseStatusBadge status={branchLicInfo.status} label={branchLicInfo.statusLabel} />
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-medium">
                                <Clock className="w-3 h-3 text-slate-500" />
                                <span>
                                  {branchLicInfo.licenseTypeLabel}
                                  {branchLicInfo.isUnlimited
                                    ? ''
                                    : ` • Exp: ${formatLicenseDateDisplay(branchLicInfo.expiryDate)} (${branchLicInfo.remainingDaysLabel})`}
                                </span>
                              </span>
                              {(() => {
                                const subSummary = storage.getShopOverrideSummary(branch);
                                return (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-800 border border-indigo-200 font-semibold">
                                    <Layers className="w-3 h-3 text-indigo-600" />
                                    <span>{subSummary.planName}</span>
                                    {subSummary.activeOverridesCount > 0 && (
                                      <span className="text-[10px] text-amber-700 font-bold">
                                        ({subSummary.activeOverridesCount} custom)
                                      </span>
                                    )}
                                  </span>
                                );
                              })()}
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-sky-50 text-sky-800 border border-sky-200 font-semibold">
                                <Users className="w-3 h-3 text-sky-600" />
                                <span>
                                  Staff: {staffLimitInfo.activeStaffCount} / {staffLimitInfo.isUnlimited ? '∞' : staffLimitInfo.maxStaff}
                                </span>
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => setViewingShop(branch)}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-purple-600 hover:bg-purple-50 transition-colors cursor-pointer"
                            title="View Shop Details"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          {canManageShops && (
                            <>
                              <button
                                type="button"
                                onClick={() => setCustomFeaturesModalShop(branch)}
                                className="p-1.5 rounded-lg text-slate-500 hover:text-purple-700 hover:bg-purple-50 transition-colors cursor-pointer"
                                title="Custom Features & Plan Overrides"
                              >
                                <Sliders className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setLicenseModalTarget({ shop: branch, mode: 'edit' })}
                                className="p-1.5 rounded-lg text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 transition-colors cursor-pointer"
                                title="Manage License"
                              >
                                <ShieldCheck className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setStaffLimitModalShop(branch)}
                                className="p-1.5 rounded-lg text-slate-500 hover:text-sky-600 hover:bg-sky-50 transition-colors cursor-pointer"
                                title="Edit Staff Limit"
                              >
                                <UserCog className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleOpenEditShop(branch)}
                                className="p-1.5 rounded-lg text-slate-500 hover:text-blue-600 hover:bg-blue-50 transition-colors cursor-pointer"
                                title="Edit Branch"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                              {!branch.isMain && (
                                <button
                                  type="button"
                                  onClick={() => handleToggleShopStatus(branch)}
                                  className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                                    branch.active !== false
                                      ? 'text-amber-600 hover:bg-amber-50'
                                      : 'text-emerald-600 hover:bg-emerald-50'
                                  }`}
                                  title={branch.active !== false ? 'Deactivate Shop' : 'Activate Shop'}
                                >
                                  <Power className="w-3.5 h-3.5" />
                                </button>
                              )}
                              {!branch.isMain && shopBranches.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() => setDeleteConfirmShop(branch)}
                                  className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                                  title="Permanently Delete Shop"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-4 gap-2 pt-3 mt-3 border-t border-slate-100 text-center text-xs">
                        <div className="bg-slate-50 p-2 rounded-lg border border-slate-100">
                          <div className="text-[10px] text-slate-400 font-semibold uppercase">Products</div>
                          <div className="font-bold text-slate-800 text-sm mt-0.5">{stats.productsCount}</div>
                        </div>
                        <div className="bg-slate-50 p-2 rounded-lg border border-slate-100">
                          <div className="text-[10px] text-slate-400 font-semibold uppercase">Sales</div>
                          <div className="font-bold text-slate-800 text-sm mt-0.5">{stats.salesCount}</div>
                        </div>
                        <div className="bg-slate-50 p-2 rounded-lg border border-slate-100">
                          <div className="text-[10px] text-slate-400 font-semibold uppercase">Revenue</div>
                          <div className="font-bold text-emerald-700 text-xs mt-0.5">{stats.salesTotal.toFixed(3)}</div>
                        </div>
                        <div className="bg-slate-50 p-2 rounded-lg border border-slate-100">
                          <div className="text-[10px] text-slate-400 font-semibold uppercase">Staff</div>
                          <div className="font-bold text-slate-800 text-sm mt-0.5">{stats.staffCount}</div>
                        </div>
                      </div>

                      <div className="pt-3 mt-2 flex items-center justify-between gap-2 flex-wrap">
                        <button
                          type="button"
                          onClick={() => setViewingShop(branch)}
                          className="text-xs font-semibold text-purple-700 hover:text-purple-900 hover:underline cursor-pointer flex items-center gap-1"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>View Details</span>
                        </button>

                        <div className="flex items-center gap-2 flex-wrap">
                          {canManageShops && !branch.isMain && (
                            <button
                              type="button"
                              onClick={() => handleToggleShopStatus(branch)}
                              className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer border ${
                                branch.active !== false
                                  ? 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100'
                                  : 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                              }`}
                            >
                              {branch.active !== false ? 'Deactivate' : 'Activate Shop'}
                            </button>
                          )}
                          {isCurrentActive ? (
                            <span className="text-xs font-bold text-purple-700 flex items-center gap-1 px-3 py-1.5 bg-purple-50 rounded-xl">
                              <Check className="w-3.5 h-3.5 text-purple-600" /> Active Context
                            </span>
                          ) : !APP_MODE_CONFIG.singleShopUiConversionEnabled && canManageShops ? (
                            <button
                              type="button"
                              onClick={() => storage.setActiveShop(branch.id)}
                              className="px-3 py-1.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold transition-all shadow-xs cursor-pointer flex items-center gap-1"
                            >
                              <Store className="w-3 h-3" />
                              <span>Switch to Shop</span>
                            </button>
                          ) : null}
                        </div>
                      </div>
                    </div>
                  );
                };

                if (!isSuperAdmin || APP_MODE_CONFIG.singleShopUiConversionEnabled) {
                  return (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {visibleBranches.map((branch) => renderShopCard(branch))}
                    </div>
                  );
                }

                const primaryBranch =
                  visibleBranches.find((b) => b.isMain || b.id === APP_MODE_CONFIG.primaryShopId) ||
                  null;
                const { maxSlots, slotMap, extraBranches } = getExtraShopSlotAllocations(visibleBranches);

                return (
                  <div className="space-y-6">
                    {/* Primary Shop (Main HQ) */}
                    {primaryBranch && (
                      <div className="space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <h4 className="font-bold text-xs sm:text-sm text-purple-950 flex items-center gap-2 uppercase tracking-wide">
                            <Building2 className="w-4 h-4 text-purple-600" />
                            <span>Primary Shop (Main Store)</span>
                          </h4>
                          <span className="text-[11px] font-semibold text-purple-700 bg-purple-50 border border-purple-200 px-2.5 py-0.5 rounded-full">
                            Always Active • Permanent HQ
                          </span>
                        </div>
                        {renderShopCard(primaryBranch, 'Primary')}
                      </div>
                    )}

                    {/* 10 Dedicated Extra Shop Slots */}
                    <div className="space-y-3">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-slate-100">
                        <div>
                          <h4 className="font-bold text-xs sm:text-sm text-slate-900 flex items-center gap-2 uppercase tracking-wide">
                            <Store className="w-4 h-4 text-indigo-600" />
                            <span>10 Extra Shop Slots (Slot 1 – Slot {maxSlots})</span>
                          </h4>
                          <p className="text-[11px] text-slate-500 mt-0.5">
                            Create isolated shops with their own Admin login, License duration, Subscription Plan / Custom Features, and Max Staff limit.
                          </p>
                        </div>
                        <span className="text-xs font-bold text-indigo-800 bg-indigo-50 border border-indigo-200 px-3 py-1 rounded-full shrink-0">
                          {extraBranches.length} / {maxSlots} Slots Occupied
                        </span>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        {Array.from({ length: maxSlots }, (_, idx) => idx + 1).map((slotNum) => {
                          const assignedShop = slotMap.get(slotNum);
                          if (assignedShop) {
                            return renderShopCard(assignedShop, `Slot ${slotNum}`);
                          }
                          return (
                            <div
                              key={`empty_slot_${slotNum}`}
                              className="p-5 rounded-xl border-2 border-dashed border-slate-300 bg-slate-50/70 hover:bg-purple-50/40 hover:border-purple-300 transition-all flex flex-col justify-between gap-3"
                            >
                              <div className="flex items-start justify-between gap-3">
                                <div className="flex items-center gap-3">
                                  <div className="w-11 h-11 rounded-xl bg-slate-200/80 text-slate-600 flex items-center justify-center font-black text-sm shrink-0">
                                    S{slotNum}
                                  </div>
                                  <div>
                                    <div className="flex items-center gap-2">
                                      <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-slate-200 text-slate-700">
                                        Slot {slotNum}
                                      </span>
                                      <span className="text-xs font-bold text-slate-700">Available Shop Slot</span>
                                    </div>
                                    <p className="text-[11px] text-slate-500 mt-1">
                                      Ready to assign a new shop name, Shop Admin email/password, license, features &amp; staff limit.
                                    </p>
                                  </div>
                                </div>
                              </div>
                              <div className="flex justify-end pt-1">
                                <button
                                  type="button"
                                  onClick={() => handleOpenAddShop(slotNum)}
                                  className="px-3.5 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-xs transition-all cursor-pointer"
                                >
                                  <Plus className="w-3.5 h-3.5" />
                                  <span>Create Shop in Slot {slotNum}</span>
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                );
              })()}
            </div>
        </div>
      )}

      {/* TAB 3: SUBSCRIPTION PLANS & FEATURE MANAGEMENT (Super Admin Only) */}
      {activeTab === 'plans' && canManageShops && (
        <SubscriptionPlansManager
          onOpenShopOverrides={(targetShop) => setCustomFeaturesModalShop(targetShop)}
          onNotify={(message, type) => setToast({ message, type })}
        />
      )}

      {/* Add User Modal */}
      {addModalOpen && canManageUsers && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl p-6 max-w-md w-full shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-bold text-base text-slate-900">Add New User</h3>
              <button
                type="button"
                onClick={() => setAddModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleAddUser} className="space-y-3.5 text-xs">
              {(() => {
                const targetShopIdForAdd = isSuperAdmin
                  ? userShopId
                  : activeUser?.shopId || storage.getActiveShopId();
                const addShopLimitInfo = storage.getShopStaffLimitInfo(targetShopIdForAdd);
                const selectedDecoded = decodeRoleChoice(addRoleChoice, targetShopIdForAdd);
                const consumesSlot = isStaffAllowanceConsumer({
                  role: selectedDecoded.role,
                  email,
                  shopId: targetShopIdForAdd,
                  active: addActiveStatus,
                });
                const blockedByLimit = consumesSlot && addShopLimitInfo.isLimitReached;

                return (
                  <div
                    className={`p-2.5 rounded-xl border text-[11px] flex items-center justify-between gap-2 ${
                      blockedByLimit
                        ? 'bg-rose-50 border-rose-200 text-rose-800'
                        : 'bg-sky-50/70 border-sky-200 text-sky-900'
                    }`}
                  >
                    <div>
                      <span className="font-bold">
                        Staff Slots ({addShopLimitInfo.shopName}):{' '}
                        {addShopLimitInfo.activeStaffCount}/
                        {addShopLimitInfo.isUnlimited ? 'Unlimited' : addShopLimitInfo.maxStaff}
                      </span>
                      {blockedByLimit && (
                        <div className="font-semibold text-rose-700 mt-0.5">
                          {STAFF_LIMIT_EXCEEDED_MESSAGE}
                        </div>
                      )}
                    </div>
                    <span className="px-2 py-0.5 rounded-full bg-white/80 font-bold text-[10px] shrink-0">
                      {addShopLimitInfo.statusLabel}
                    </span>
                  </div>
                );
              })()}

              {formError && (
                <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-semibold">
                  {formError}
                </div>
              )}

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Name *</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Enter full name"
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl font-semibold focus:outline-hidden focus:border-blue-600"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Email *</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Enter email address"
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl font-mono focus:outline-hidden focus:border-blue-600"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block font-semibold text-slate-700">Role *</label>
                  {canManageRoles && (
                    <button
                      type="button"
                      onClick={() => {
                        const targetShopIdForModal = isSuperAdmin
                          ? userShopId
                          : activeUser?.shopId || storage.getActiveShopId();
                        setCustomRolesModalShopId(
                          targetShopIdForModal !== 'all' ? targetShopIdForModal : undefined
                        );
                        setCustomRolesModalOpen(true);
                      }}
                      className="text-[11px] font-bold text-purple-700 hover:underline cursor-pointer"
                    >
                      + Manage Custom Roles
                    </button>
                  )}
                </div>
                {(() => {
                  const targetShopIdForRoles = isSuperAdmin
                    ? userShopId
                    : activeUser?.shopId || storage.getActiveShopId();
                  const shopCustomRoles = storage.getCustomRoles(targetShopIdForRoles);
                  return (
                    <select
                      value={addRoleChoice}
                      onChange={(e) => setAddRoleChoice(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-xl font-semibold bg-white focus:outline-hidden focus:border-blue-600 cursor-pointer"
                    >
                      {canAssignAdminRole && (
                        <option value="admin">Shop Admin (Owner — Does not consume staff slot)</option>
                      )}
                      <optgroup label="Standard Role Presets">
                        {STAFF_ROLE_PRESETS.map((p) => (
                          <option key={p.presetId} value={`preset:${p.presetId}`}>
                            {p.name}
                          </option>
                        ))}
                      </optgroup>
                      {shopCustomRoles.length > 0 && (
                        <optgroup label="Shop Custom Roles">
                          {shopCustomRoles.map((cr) => (
                            <option key={cr.id} value={`custom:${cr.id}`}>
                              ★ {cr.name}
                            </option>
                          ))}
                        </optgroup>
                      )}
                    </select>
                  );
                })()}
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Assigned Shop Branch *</label>
                {isSuperAdmin ? (
                  <select
                    value={userShopId}
                    onChange={(e) => {
                      setUserShopId(e.target.value);
                      if (addRoleChoice.startsWith('custom:')) {
                        setAddRoleChoice('preset:cashier_pos');
                      }
                    }}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl font-semibold bg-white focus:outline-hidden focus:border-blue-600 cursor-pointer"
                  >
                    {shopBranches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name} {b.isMain ? '(Main Branch)' : ''} — {b.location}
                      </option>
                    ))}
                  </select>
                ) : (
                  <div className="w-full px-3 py-2.5 border border-slate-200 rounded-xl font-semibold bg-slate-50 text-slate-700 flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <Store className="w-4 h-4 text-blue-600" />
                      <span>{currentShop?.name || 'Current Shop Branch'}</span>
                    </div>
                    <span className="text-[10px] font-bold text-slate-500 bg-slate-200/80 px-2 py-0.5 rounded-full">
                      Shop Admin (Locked to this shop)
                    </span>
                  </div>
                )}
                <p className="text-[11px] text-slate-500 mt-1">
                  Users assigned to a branch will strictly only see and operate on that branch's data.
                </p>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Password * (min. 6 characters)</label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter password (min 6 characters)"
                    autoComplete="new-password"
                    className="w-full px-3 py-2 pr-9 border border-slate-300 rounded-xl font-mono focus:outline-hidden focus:border-blue-600"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                    tabIndex={-1}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {/* Account Status Switch */}
              <div className="flex items-center justify-between p-3 rounded-xl bg-slate-50 border border-slate-200">
                <div>
                  <div className="font-semibold text-slate-800">Account Status</div>
                  <div className="text-[11px] text-slate-500">
                    {addActiveStatus ? 'Enabled — user can sign in and operate' : 'Disabled — access is blocked'}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setAddActiveStatus(!addActiveStatus)}
                  className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-hidden ${
                    addActiveStatus ? 'bg-emerald-600' : 'bg-slate-300'
                  }`}
                >
                  <span
                    className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-lg ring-0 transition duration-200 ease-in-out ${
                      addActiveStatus ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>

              {/* Optional Field Sales Agent Dual-Role Opt-in (Default OFF) */}
              {addRoleChoice !== 'admin' && (
                <div className="p-3 rounded-xl bg-indigo-50/60 border border-indigo-200/80">
                  <label className="flex items-start gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={addAlsoFieldAgent}
                      onChange={(e) => setAddAlsoFieldAgent(e.target.checked)}
                      className="mt-0.5 rounded text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                    />
                    <div>
                      <span className="font-bold text-slate-800">Also Enable as Field Sales Agent</span>
                      <p className="text-[11px] text-slate-600 mt-0.5">
                        Keep unchecked for normal counter staff (cash goes directly to Main Shop Drawer). Enable only if this staff member also conducts outside field sales with Hand Cash tracking.
                      </p>
                    </div>
                  </label>
                </div>
              )}

              {/* Firebase Authentication Integration */}
              <div className="p-3 rounded-xl bg-orange-50/60 border border-orange-200/80">
                <label className="flex items-start gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={provisionWithFirebase}
                    onChange={(e) => setProvisionWithFirebase(e.target.checked)}
                    className="mt-0.5 rounded text-orange-600 focus:ring-orange-500 cursor-pointer"
                  />
                  <div>
                    <span className="font-bold text-slate-800">Provision in Firebase Authentication</span>
                    <p className="text-[11px] text-slate-600 mt-0.5">
                      Securely handles password encryption and cloud credentials via project <strong className="font-mono text-slate-700">{firebaseConfig.projectId}</strong>.
                    </p>
                  </div>
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAddModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-slate-600 hover:bg-slate-100 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingAdd}
                  className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-bold shadow-xs cursor-pointer flex items-center gap-1.5"
                >
                  {isSubmittingAdd ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      <span>Creating User...</span>
                    </>
                  ) : (
                    <>
                      <Plus className="w-3.5 h-3.5" />
                      <span>Create User</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit User Modal */}
      {editingUser && canManageUsers && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl p-6 max-w-md w-full shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-bold text-base text-slate-900">Edit User</h3>
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleUpdateUser} className="space-y-3.5 text-xs">
              {editFormError && (
                <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-semibold">
                  {editFormError}
                </div>
              )}

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Name *</label>
                <input
                  type="text"
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  placeholder="Enter full name"
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl font-semibold focus:outline-hidden focus:border-blue-600"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Email *</label>
                <input
                  type="email"
                  required
                  value={editEmail}
                  onChange={(e) => setEditEmail(e.target.value)}
                  placeholder="Enter email address"
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl font-mono focus:outline-hidden focus:border-blue-600"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Role *</label>
                {(editingUser.email || '').trim().toLowerCase() === 'gdrasel04@gmail.com' ? (
                  <div className="w-full px-3 py-2 border border-purple-200 rounded-xl font-bold bg-purple-50 text-purple-900 flex items-center justify-between text-xs">
                    <span>Super Admin (Permanent System Owner)</span>
                    <span className="text-[10px] bg-purple-200 text-purple-800 px-2 py-0.5 rounded-md uppercase tracking-wider">Locked</span>
                  </div>
                ) : (() => {
                  const editTargetShopId = isSuperAdmin
                    ? (editShopId === 'all' ? 'branch_1' : editShopId)
                    : (editingUser.shopId || storage.getActiveShopId());
                  const editShopCustomRoles = storage.getCustomRoles(editTargetShopId);
                  return (
                    <select
                      value={editRoleChoice}
                      onChange={(e) => setEditRoleChoice(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-xl font-semibold bg-white focus:outline-hidden focus:border-blue-600 cursor-pointer"
                    >
                      {canAssignAdminRole && (
                        <option value="admin">Shop Admin (Owner — Does not consume staff slot)</option>
                      )}
                      <optgroup label="Standard Role Presets">
                        {STAFF_ROLE_PRESETS.map((p) => (
                          <option key={p.presetId} value={`preset:${p.presetId}`}>
                            {p.name}
                          </option>
                        ))}
                      </optgroup>
                      {editShopCustomRoles.length > 0 && (
                        <optgroup label="Shop Custom Roles">
                          {editShopCustomRoles.map((cr) => (
                            <option key={cr.id} value={`custom:${cr.id}`}>
                              ★ {cr.name}
                            </option>
                          ))}
                        </optgroup>
                      )}
                    </select>
                  );
                })()}
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Assigned Shop Branch *</label>
                {isSuperAdmin ? (
                  <select
                    value={editShopId}
                    onChange={(e) => {
                      setEditShopId(e.target.value);
                      if (editRoleChoice.startsWith('custom:')) {
                        setEditRoleChoice('preset:cashier_pos');
                      }
                    }}
                    disabled={(editingUser.email || '').trim().toLowerCase() === 'gdrasel04@gmail.com'}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl font-semibold bg-white focus:outline-hidden focus:border-blue-600 disabled:opacity-60 cursor-pointer"
                  >
                    {(editingUser.email || '').trim().toLowerCase() === 'gdrasel04@gmail.com' && (
                      <option value="all">All Branches (Global Super Admin)</option>
                    )}
                    {shopBranches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name} {b.isMain ? '(Main Branch)' : ''} — {b.location}
                      </option>
                    ))}
                  </select>
                ) : (
                  <div className="w-full px-3 py-2.5 border border-slate-200 rounded-xl font-semibold bg-slate-50 text-slate-700 flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <Store className="w-4 h-4 text-blue-600" />
                      <span>{shopBranches.find((b) => b.id === (editingUser.shopId || currentShop?.id))?.name || currentShop?.name || 'No Shop Assigned'}</span>
                    </div>
                    <span className="text-[10px] font-bold text-slate-500 bg-slate-200/80 px-2 py-0.5 rounded-full">
                      Shop Admin (Locked to this shop)
                    </span>
                  </div>
                )}
                <p className="text-[11px] text-slate-500 mt-1">
                  Assigned branch isolates this user's visible products, sales, customers, and transactions.
                </p>
              </div>

              {/* Status Switch (Active / Disabled) */}
              <div className="flex items-center justify-between p-3 rounded-xl bg-slate-50 border border-slate-200">
                <div>
                  <div className="font-semibold text-slate-800">Account Access</div>
                  <div className="text-[11px] text-slate-500">
                    {editActiveStatus ? 'Enabled — user is active' : 'Disabled — login is prevented'}
                  </div>
                </div>
                {editingUser.id === 'usr_1' ||
                editingUser.role === 'super_admin' ||
                isSuperAdminEmail(editingUser.email) ? (
                  <span className="text-[10px] text-slate-400 font-semibold flex items-center gap-1 bg-slate-200/60 px-2 py-1 rounded-md">
                    <Lock className="w-3 h-3" />
                    <span>Owner Locked</span>
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => setEditActiveStatus(!editActiveStatus)}
                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-hidden ${
                      editActiveStatus ? 'bg-emerald-600' : 'bg-slate-300'
                    }`}
                  >
                    <span
                      className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-lg ring-0 transition duration-200 ease-in-out ${
                        editActiveStatus ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                )}
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Update Password (optional, min. 6 characters)
                </label>
                <div className="relative">
                  <input
                    type={showEditPassword ? 'text' : 'password'}
                    value={editPassword}
                    onChange={(e) => setEditPassword(e.target.value)}
                    placeholder="Leave blank to keep existing password"
                    autoComplete="new-password"
                    className="w-full px-3 py-2 pr-9 border border-slate-300 rounded-xl font-mono focus:outline-hidden focus:border-blue-600"
                  />
                  <button
                    type="button"
                    onClick={() => setShowEditPassword((prev) => !prev)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                    tabIndex={-1}
                  >
                    {showEditPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {/* Optional Field Sales Agent Dual-Role Opt-in */}
              {editRoleChoice !== 'admin' &&
                (editingUser.email || '').trim().toLowerCase() !== 'gdrasel04@gmail.com' && (
                  <div className="p-3 rounded-xl bg-indigo-50/60 border border-indigo-200/80">
                    <label className="flex items-start gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={editAlsoFieldAgent}
                        onChange={(e) => setEditAlsoFieldAgent(e.target.checked)}
                        className="mt-0.5 rounded text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                      />
                      <div>
                        <span className="font-bold text-slate-800">Also Enable as Field Sales Agent</span>
                        <p className="text-[11px] text-slate-600 mt-0.5">
                          Default OFF. Keep unchecked for normal shop staff (no Hand Cash ledger). Enable only if this employee also tracks Field Agent Hand Cash routes.
                        </p>
                      </div>
                    </label>
                  </div>
                )}

              {/* Firebase Password Reset Action */}
              {editingUser.email && (
                <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200 flex items-center justify-between gap-2">
                  <div>
                    <div className="font-bold text-amber-900">Firebase Password Reset</div>
                    <div className="text-[11px] text-amber-700">
                      Send password reset email via Firebase to <span className="font-mono">{editingUser.email}</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={resetSendingEmail === editingUser.email}
                    onClick={() => handleSendPasswordReset(editingUser.email, editingUser.name)}
                    className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold shadow-2xs transition-colors flex items-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-50"
                  >
                    {resetSendingEmail === editingUser.email ? (
                      <RefreshCw className="w-3 h-3 animate-spin" />
                    ) : (
                      <Mail className="w-3 h-3" />
                    )}
                    <span>Send Reset Email</span>
                  </button>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingUser(null)}
                  className="px-4 py-2 rounded-xl text-slate-600 hover:bg-slate-100 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingEdit}
                  className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-bold shadow-xs cursor-pointer flex items-center gap-1.5"
                >
                  {isSubmittingEdit ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      <span>Saving Changes...</span>
                    </>
                  ) : (
                    <span>Save Changes</span>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete User Confirmation Modal */}
      {deleteConfirmUser && canManageUsers && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl p-6 max-w-md w-full shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95">
            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center border border-rose-200 shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-bold text-base text-slate-900">Remove User Account</h3>
                <p className="text-xs text-slate-500">Revoke system access for this staff member</p>
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs mb-4 space-y-2">
              <div className="flex items-center gap-2">
                <div
                  className={`w-7 h-7 rounded-full ${
                    avatarByRole[deleteConfirmUser.role] || deleteConfirmUser.avatarColor || 'bg-blue-600'
                  } text-white flex items-center justify-center font-bold text-xs`}
                >
                  {deleteConfirmUser.name.charAt(0)}
                </div>
                <div>
                  <div className="font-bold text-slate-900">{deleteConfirmUser.name}</div>
                  <div className="text-slate-500 font-mono text-[11px]">{deleteConfirmUser.email || 'No email registered'}</div>
                </div>
              </div>
              <div className="text-slate-600 pt-1 border-t border-slate-200">
                Assigned Role: <span className="font-bold text-slate-800">{getRoleLabel(deleteConfirmUser)}</span>
              </div>
              <p className="text-[11px] text-amber-700 font-medium">
                Historical invoices, POS checkouts, and repair jobs registered under this staff member will remain intact in the database for audit integrity.
              </p>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteConfirmUser(null)}
                className="px-4 py-2 rounded-xl text-slate-600 hover:bg-slate-100 font-semibold text-xs cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteUser}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs shadow-xs cursor-pointer flex items-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Confirm Remove</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Permanently Delete Shop Confirmation Modal */}
      {deleteConfirmShop && canManageShops && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl p-6 max-w-md w-full shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95">
            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center border border-rose-200 shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-bold text-base text-slate-900">Permanently Delete Shop</h3>
                <p className="text-xs text-rose-600 font-semibold">Irreversible Shop & Data Removal</p>
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs mb-4 space-y-2">
              <div className="flex items-center gap-2">
                <Store className="w-4 h-4 text-purple-600 shrink-0" />
                <div className="font-bold text-slate-900 text-sm">{deleteConfirmShop.name}</div>
              </div>
              <p className="text-[11px] text-slate-500 font-medium">{deleteConfirmShop.location}</p>
              <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-[11px] font-medium leading-relaxed">
                <strong>WARNING:</strong> This action permanently deletes this shop branch, all its assigned admin and staff user accounts, and all products, IMEI inventory, sales, purchases, invoices, repairs, and records scoped to this shop. This action cannot be undone.
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={isDeletingShop}
                onClick={() => setDeleteConfirmShop(null)}
                className="px-4 py-2 rounded-xl text-slate-600 hover:bg-slate-100 font-semibold text-xs cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isDeletingShop}
                onClick={handleConfirmDeleteShop}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs shadow-xs cursor-pointer flex items-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{isDeletingShop ? 'Deleting...' : 'Permanently Delete'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add Shop Branch Modal (Super Admin — Multi-Shop Only) */}
      {!APP_MODE_CONFIG.singleShopUiConversionEnabled && addShopModalOpen && canManageShops && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl p-6 max-w-lg w-full shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-bold text-base text-slate-900 flex items-center gap-2">
                <Store className="w-4 h-4 text-purple-600" />
                <span>Create Shop in Slot {shopSlotNumber}</span>
                <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-purple-100 text-purple-800">
                  Slot {shopSlotNumber} / {APP_MODE_CONFIG.maxExtraShopSlots || 10}
                </span>
              </h3>
              <button
                type="button"
                onClick={() => setAddShopModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveAddShop} className="space-y-3.5 text-xs">
              {shopFormError && (
                <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-semibold">
                  {shopFormError}
                </div>
              )}

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Dedicated Slot Assignment *</label>
                {(() => {
                  const { maxSlots, slotMap } = getExtraShopSlotAllocations(shopBranches);
                  return (
                    <select
                      value={shopSlotNumber}
                      onChange={(e) => setShopSlotNumber(Number(e.target.value))}
                      className="w-full px-3 py-2 border border-purple-200 rounded-xl font-bold bg-purple-50/40 text-purple-950 focus:outline-hidden focus:border-purple-600 cursor-pointer"
                    >
                      {Array.from({ length: maxSlots }, (_, idx) => idx + 1).map((sNum) => {
                        const existing = slotMap.get(sNum);
                        return (
                          <option key={sNum} value={sNum} disabled={Boolean(existing)}>
                            Slot {sNum} {existing ? `— Occupied (${existing.name})` : '— Available'}
                          </option>
                        );
                      })}
                    </select>
                  );
                })()}
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Shop Name *</label>
                <input
                  type="text"
                  required
                  value={shopName}
                  onChange={(e) => setShopName(e.target.value)}
                  placeholder="Enter shop name"
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl font-semibold focus:outline-hidden focus:border-purple-600"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Address / Location *</label>
                <input
                  type="text"
                  required
                  value={shopLocation}
                  onChange={(e) => setShopLocation(e.target.value)}
                  placeholder="Enter shop address or location"
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:outline-hidden focus:border-purple-600"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Phone</label>
                  <input
                    type="text"
                    value={shopPhone}
                    onChange={(e) => setShopPhone(e.target.value)}
                    placeholder="Enter phone number"
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:outline-hidden focus:border-purple-600"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Email</label>
                  <input
                    type="email"
                    value={shopEmail}
                    onChange={(e) => setShopEmail(e.target.value)}
                    placeholder="Enter branch email"
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:outline-hidden focus:border-purple-600"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">CR Number</label>
                  <input
                    type="text"
                    value={shopCr}
                    onChange={(e) => setShopCr(e.target.value)}
                    placeholder="Enter CR number"
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl font-mono focus:outline-hidden focus:border-purple-600"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">VAT Number</label>
                  <input
                    type="text"
                    value={shopVat}
                    onChange={(e) => setShopVat(e.target.value)}
                    placeholder="Enter 15-digit VAT TRN"
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl font-mono focus:outline-hidden focus:border-purple-600"
                  />
                </div>
              </div>

              {/* License Configuration Section */}
              <LicenseConfigFields
                title="License Configuration"
                value={shopLicenseDraft}
                onChange={setShopLicenseDraft}
              />

              {/* Staff Account Limit Configuration */}
              <StaffLimitConfigFields
                title="Maximum Allowed Staff Accounts"
                value={shopStaffLimitDraft}
                onChange={setShopStaffLimitDraft}
              />

              {/* Subscription Plan Selection + Inline Custom Features */}
              <div className="p-3.5 rounded-xl bg-indigo-50/70 border border-indigo-200 space-y-2.5">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <label className="font-bold text-indigo-950 flex items-center gap-1.5">
                    <Layers className="w-3.5 h-3.5 text-indigo-600" />
                    <span>Subscription Plan &amp; Custom Features</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowInlineCustomFeatures((v) => !v)}
                    className="px-2.5 py-1 rounded-lg bg-white border border-indigo-300 hover:bg-indigo-100 text-indigo-800 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Sliders className="w-3 h-3" />
                    <span>
                      {showInlineCustomFeatures
                        ? 'Hide Custom Features'
                        : `Customize Features (${Object.keys(shopFeatureOverrides).length})`}
                    </span>
                  </button>
                </div>
                <select
                  value={shopSubscriptionPlanId}
                  onChange={(e) => setShopSubscriptionPlanId(e.target.value)}
                  className="w-full px-3 py-2 border border-indigo-200 rounded-xl font-bold bg-white text-slate-800 focus:outline-hidden focus:border-indigo-600 cursor-pointer"
                >
                  {storage.getSubscriptionPlans().map((plan) => (
                    <option key={plan.id} value={plan.id}>
                      {plan.name} ({plan.featureAccessPercentage}%) {plan.tierType === 'system' ? '— System Plan' : '— Custom Plan'}
                    </option>
                  ))}
                </select>

                {showInlineCustomFeatures && (() => {
                  const selectedPlan = storage.getSubscriptionPlans().find((p) => p.id === shopSubscriptionPlanId);
                  const groups = getFeaturesGroupedByCategory();
                  const q = inlineFeatureSearch.trim().toLowerCase();
                  return (
                    <div className="pt-2 border-t border-indigo-200/80 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <div className="relative flex-1">
                          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                          <input
                            type="text"
                            value={inlineFeatureSearch}
                            onChange={(e) => setInlineFeatureSearch(e.target.value)}
                            placeholder="Filter features..."
                            className="w-full pl-8 pr-2.5 py-1.5 text-[11px] border border-indigo-200 rounded-lg bg-white focus:outline-hidden focus:border-indigo-500"
                          />
                        </div>
                        {Object.keys(shopFeatureOverrides).length > 0 && (
                          <button
                            type="button"
                            onClick={() => setShopFeatureOverrides({})}
                            className="px-2 py-1 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 text-[10px] font-bold cursor-pointer"
                          >
                            Reset ({Object.keys(shopFeatureOverrides).length})
                          </button>
                        )}
                      </div>
                      <div className="max-h-56 overflow-y-auto space-y-2 pr-1">
                        {groups.map((grp) => {
                          const matching = grp.features.filter(
                            (f) =>
                              !q ||
                              f.name.toLowerCase().includes(q) ||
                              f.key.toLowerCase().includes(q) ||
                              grp.category.label.toLowerCase().includes(q)
                          );
                          if (matching.length === 0) return null;
                          return (
                            <div key={grp.category.id} className="bg-white rounded-lg border border-indigo-100 p-2 space-y-1.5">
                              <div className="text-[10px] font-bold uppercase text-indigo-800">{grp.category.label}</div>
                              {matching.map((feat) => {
                                const planDefault = selectedPlan?.features?.[feat.key] === true;
                                const curMode = shopFeatureOverrides[feat.key]?.mode;
                                const setMode = (next: ShopFeatureOverrideMode | 'default') => {
                                  setShopFeatureOverrides((prev) => {
                                    const copy = { ...prev };
                                    if (next === 'default') {
                                      delete copy[feat.key];
                                    } else {
                                      copy[feat.key] = {
                                        mode: next,
                                        updatedAt: new Date().toISOString(),
                                        updatedBy: activeUser?.email || 'Super Admin',
                                      };
                                    }
                                    return copy;
                                  });
                                };
                                return (
                                  <div key={feat.key} className="flex items-center justify-between gap-2 text-[11px] py-0.5">
                                    <div className="min-w-0 flex-1">
                                      <span className="font-semibold text-slate-800 truncate block">{feat.name}</span>
                                      <span className="text-[10px] text-slate-400">
                                        Plan: {planDefault ? 'On' : 'Off'}
                                      </span>
                                    </div>
                                    <div className="flex items-center gap-1 shrink-0">
                                      <button
                                        type="button"
                                        onClick={() => setMode('default')}
                                        className={`px-1.5 py-0.5 rounded text-[10px] font-bold border cursor-pointer ${
                                          !curMode
                                            ? 'bg-slate-800 text-white border-slate-800'
                                            : 'bg-slate-50 text-slate-600 border-slate-200'
                                        }`}
                                      >
                                        Plan
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setMode('enabled')}
                                        className={`px-1.5 py-0.5 rounded text-[10px] font-bold border cursor-pointer ${
                                          curMode === 'enabled'
                                            ? 'bg-emerald-600 text-white border-emerald-600'
                                            : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                        }`}
                                      >
                                        Allow
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setMode('disabled')}
                                        className={`px-1.5 py-0.5 rounded text-[10px] font-bold border cursor-pointer ${
                                          curMode === 'disabled'
                                            ? 'bg-rose-600 text-white border-rose-600'
                                            : 'bg-rose-50 text-rose-700 border-rose-200'
                                        }`}
                                      >
                                        Block
                                      </button>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })()}
              </div>

              {/* Status Switch (Active / Disabled) */}
              <div className="flex items-center justify-between p-3 rounded-xl bg-slate-50 border border-slate-200">
                <div>
                  <div className="font-semibold text-slate-800">Shop Status</div>
                  <div className="text-[11px] text-slate-500">
                    {shopActive ? 'Active — operational and accessible' : 'Deactivated — access disabled for non-super-admins'}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShopActive(!shopActive)}
                  className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-hidden ${
                    shopActive ? 'bg-emerald-600' : 'bg-slate-300'
                  }`}
                >
                  <span
                    className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-lg ring-0 transition duration-200 ease-in-out ${
                      shopActive ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>

              {/* Assign Shop Admin (Email + Password) */}
              <div className="p-3.5 rounded-xl bg-purple-50/70 border border-purple-200 space-y-3">
                <div className="flex items-center gap-1.5 text-purple-900 font-bold">
                  <ShieldCheck className="w-4 h-4 text-purple-600" />
                  <span>Assign Shop Admin (Login Account)</span>
                </div>
                <p className="text-[11px] text-purple-800 leading-snug">
                  Assign an Admin email and password. This account will log in only to this assigned shop with complete operational access, and will never see Super Admin controls, information, or other shops.
                </p>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Admin Full Name</label>
                  <input
                    type="text"
                    value={shopAdminName}
                    onChange={(e) => setShopAdminName(e.target.value)}
                    placeholder="e.g. Branch Admin"
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:outline-hidden focus:border-purple-600 bg-white"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Admin Email</label>
                    <input
                      type="email"
                      value={shopAdminEmail}
                      onChange={(e) => setShopAdminEmail(e.target.value)}
                      placeholder="Enter admin email"
                      className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:outline-hidden focus:border-purple-600 bg-white"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Admin Password</label>
                    <div className="relative">
                      <input
                        type={showShopAdminPassword ? 'text' : 'password'}
                        value={shopAdminPassword}
                        onChange={(e) => setShopAdminPassword(e.target.value)}
                        placeholder="min. 6 characters"
                        minLength={6}
                        className="w-full px-3 py-2 pr-8 border border-slate-300 rounded-xl focus:outline-hidden focus:border-purple-600 bg-white font-mono"
                      />
                      <button
                        type="button"
                        onClick={() => setShowShopAdminPassword(!showShopAdminPassword)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                      >
                        {showShopAdminPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 pt-1 text-[11px] font-semibold text-purple-700 bg-purple-100/60 p-2 rounded-lg">
                  <ShieldCheck className="w-3.5 h-3.5 text-purple-600 shrink-0" />
                  <span>Admin account is automatically created with Role = Admin and bound strictly to this shop.</span>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAddShopModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-slate-600 hover:bg-slate-100 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingShop}
                  className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 disabled:opacity-50 text-white font-bold shadow-xs cursor-pointer flex items-center gap-1.5"
                >
                  {isSubmittingShop && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
                  <span>Save Branch</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Shop Branch Modal (Super Admin) */}
      {editingShop && canManageShops && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl p-6 max-w-lg w-full shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-bold text-base text-slate-900 flex items-center gap-2">
                <Store className="w-4 h-4 text-purple-600" />
                <span>Edit Shop Branch</span>
              </h3>
              <button
                type="button"
                onClick={() => setEditingShop(null)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveEditShop} className="space-y-3.5 text-xs">
              {shopFormError && (
                <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-semibold">
                  {shopFormError}
                </div>
              )}

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Branch Name *</label>
                <input
                  type="text"
                  required
                  value={shopName}
                  onChange={(e) => setShopName(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl font-semibold focus:outline-hidden focus:border-purple-600"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Address / Location *</label>
                <input
                  type="text"
                  required
                  value={shopLocation}
                  onChange={(e) => setShopLocation(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:outline-hidden focus:border-purple-600"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Phone</label>
                  <input
                    type="text"
                    value={shopPhone}
                    onChange={(e) => setShopPhone(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:outline-hidden focus:border-purple-600"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Email</label>
                  <input
                    type="email"
                    value={shopEmail}
                    onChange={(e) => setShopEmail(e.target.value)}
                    placeholder="Enter branch email"
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:outline-hidden focus:border-purple-600"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">CR Number</label>
                  <input
                    type="text"
                    value={shopCr}
                    onChange={(e) => setShopCr(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl font-mono focus:outline-hidden focus:border-purple-600"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">VAT Number</label>
                  <input
                    type="text"
                    value={shopVat}
                    onChange={(e) => setShopVat(e.target.value)}
                    placeholder="Enter 15-digit VAT TRN"
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl font-mono focus:outline-hidden focus:border-purple-600"
                  />
                </div>
              </div>

              {/* Subscription Plan Selection (Preserves existing Custom Feature Overrides) */}
              <div className="p-3.5 rounded-xl bg-indigo-50/70 border border-indigo-200 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="font-bold text-indigo-950 flex items-center gap-1.5">
                    <Layers className="w-3.5 h-3.5 text-indigo-600" />
                    <span>Subscription Plan</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      const target = editingShop;
                      setEditingShop(null);
                      setCustomFeaturesModalShop(target);
                    }}
                    className="text-[11px] font-bold text-purple-700 hover:underline flex items-center gap-1 cursor-pointer"
                  >
                    <Sliders className="w-3 h-3" />
                    <span>Custom Features</span>
                  </button>
                </div>
                <select
                  value={shopSubscriptionPlanId}
                  onChange={(e) => setShopSubscriptionPlanId(e.target.value)}
                  className="w-full px-3 py-2 border border-indigo-200 rounded-xl font-bold bg-white text-slate-800 focus:outline-hidden focus:border-indigo-600 cursor-pointer"
                >
                  {storage.getSubscriptionPlans().map((plan) => (
                    <option key={plan.id} value={plan.id}>
                      {plan.name} ({plan.featureAccessPercentage}%) {plan.tierType === 'system' ? '— System Plan' : '— Custom Plan'}
                    </option>
                  ))}
                </select>
                <p className="text-[10px] text-indigo-800">
                  Changing plans preserves all individual shop custom feature overrides.
                </p>
              </div>

              {/* Staff Account Limit Configuration */}
              <StaffLimitConfigFields
                title="Maximum Allowed Staff Accounts"
                value={shopStaffLimitDraft}
                onChange={setShopStaffLimitDraft}
              />

              {/* Status Switch (Active / Disabled) */}
              <div className="flex items-center justify-between p-3 rounded-xl bg-slate-50 border border-slate-200">
                <div>
                  <div className="font-semibold text-slate-800">Shop Status</div>
                  <div className="text-[11px] text-slate-500">
                    {shopActive ? 'Active — operational and accessible' : 'Deactivated — access disabled for non-super-admins'}
                  </div>
                </div>
                {editingShop.isMain ? (
                  <span className="text-[10px] text-purple-700 font-bold bg-purple-50 border border-purple-200 px-2 py-1 rounded-md">
                    Headquarters (Always Active)
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => setShopActive(!shopActive)}
                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-hidden ${
                      shopActive ? 'bg-emerald-600' : 'bg-slate-300'
                    }`}
                  >
                    <span
                      className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-lg ring-0 transition duration-200 ease-in-out ${
                        shopActive ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                )}
              </div>

              {/* Assign / Update Shop Admin */}
              <div className="p-3.5 rounded-xl bg-purple-50/70 border border-purple-200 space-y-3">
                <div className="flex items-center gap-1.5 text-purple-900 font-bold">
                  <ShieldCheck className="w-4 h-4 text-purple-600" />
                  <span>Assigned Shop Admin (Account Login)</span>
                </div>
                <p className="text-[11px] text-purple-800 leading-snug">
                  Manage the Admin login assigned to this shop branch. This user logs in only to this shop without Super Admin access.
                </p>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Admin Full Name</label>
                  <input
                    type="text"
                    value={shopAdminName}
                    onChange={(e) => setShopAdminName(e.target.value)}
                    placeholder="e.g. Branch Admin"
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:outline-hidden focus:border-purple-600 bg-white"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Admin Email</label>
                    <input
                      type="email"
                      value={shopAdminEmail}
                      onChange={(e) => setShopAdminEmail(e.target.value)}
                      placeholder="Enter admin email"
                      className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:outline-hidden focus:border-purple-600 bg-white"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">New Password (optional)</label>
                    <div className="relative">
                      <input
                        type={showShopAdminPassword ? 'text' : 'password'}
                        value={shopAdminPassword}
                        onChange={(e) => setShopAdminPassword(e.target.value)}
                        placeholder="Leave blank to keep"
                        minLength={6}
                        className="w-full px-3 py-2 pr-8 border border-slate-300 rounded-xl focus:outline-hidden focus:border-purple-600 bg-white font-mono"
                      />
                      <button
                        type="button"
                        onClick={() => setShowShopAdminPassword(!showShopAdminPassword)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                      >
                        {showShopAdminPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  </div>
                </div>

                {shopAdminPassword && (
                  <div className="flex items-center gap-2 pt-0.5">
                    <input
                      type="checkbox"
                      id="editShopProvisionFirebase"
                      checked={provisionAdminFirebase}
                      onChange={(e) => setProvisionAdminFirebase(e.target.checked)}
                      className="w-4 h-4 rounded text-purple-600 focus:ring-purple-500"
                    />
                    <label htmlFor="editShopProvisionFirebase" className="text-slate-700 text-[11px] font-semibold cursor-pointer">
                      Update / Provision Firebase Authentication login with new password
                    </label>
                  </div>
                )}
              </div>

              <div className="flex items-center gap-2 pt-1">
                <input
                  type="checkbox"
                  id="editShopIsMain"
                  checked={shopIsMain}
                  onChange={(e) => setShopIsMain(e.target.checked)}
                  className="w-4 h-4 rounded text-purple-600 focus:ring-purple-500"
                />
                <label htmlFor="editShopIsMain" className="text-slate-700 font-semibold cursor-pointer">
                  Primary / main headquarters branch
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingShop(null)}
                  className="px-4 py-2 rounded-xl text-slate-600 hover:bg-slate-100 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingShop}
                  className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 disabled:opacity-50 text-white font-bold shadow-xs cursor-pointer flex items-center gap-1.5"
                >
                  {isSubmittingShop && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
                  <span>Save Changes</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* View Shop Details Modal (Super Admin) */}
      {viewingShop && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          {(() => {
            const viewingShopLogo = viewingShop.logo || viewingShop.logoUrl || viewingShop.settings?.logoUrl || viewingShop.settings?.logo;
            const viewingShopAdminEmail =
              viewingShop.adminEmail ||
              (viewingShop.isMain ? 'gdrasel04@gmail.com' : undefined) ||
              (state.users || []).find(
                (u) =>
                  (u.shopId === viewingShop.id || (!u.shopId && viewingShop.isMain)) &&
                  (u.role === 'admin' || u.role === 'manager')
              )?.email;

            return (
              <div className="bg-white rounded-3xl p-6 max-w-2xl w-full shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95 max-h-[90vh] overflow-y-auto">
                <div className="flex items-center justify-between pb-4 border-b border-slate-100">
                  <div className="flex items-center gap-3">
                    {viewingShopLogo ? (
                      <img
                        src={viewingShopLogo}
                        alt={viewingShop.name}
                        className="w-12 h-12 rounded-2xl object-contain border border-slate-200 bg-white p-1 shrink-0 shadow-xs"
                      />
                    ) : (
                      <div className="w-12 h-12 rounded-2xl bg-purple-100 text-purple-700 flex items-center justify-center font-bold shadow-xs shrink-0">
                        <Store className="w-6 h-6 text-purple-600" />
                      </div>
                    )}
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="font-black text-base text-slate-900">{viewingShop.name}</h3>
                        {viewingShop.isMain && (
                          <span className="bg-purple-100 text-purple-800 text-[10px] font-bold px-2 py-0.5 rounded-full uppercase">
                            Main Branch
                          </span>
                        )}
                        {viewingShop.active !== false ? (
                          <span className="bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold px-2 py-0.5 rounded-full flex items-center gap-1">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span> Active
                          </span>
                        ) : (
                          <span className="bg-rose-50 text-rose-700 border border-rose-200 text-[10px] font-bold px-2 py-0.5 rounded-full flex items-center gap-1">
                            <span className="w-1.5 h-1.5 rounded-full bg-rose-500"></span> Deactivated
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500 font-mono mt-0.5">Shop Code: {viewingShop.id}</p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setViewingShop(null)}
                    className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-500 flex items-center justify-center font-bold text-sm cursor-pointer transition-colors"
                  >
                    ✕
                  </button>
                </div>

                <div className="space-y-5 pt-4 text-xs">
                  {/* Official Information Card */}
                  <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200 grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Location / Address</div>
                      <div className="font-semibold text-slate-800 mt-0.5 flex items-start gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                        <span>{viewingShop.location || 'No address registered'}</span>
                      </div>
                    </div>

                    <div>
                      <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Contact Phone</div>
                      <div className="font-semibold text-slate-800 mt-0.5 flex items-center gap-1.5">
                        <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span>{viewingShop.phone || 'Not registered'}</span>
                      </div>
                    </div>

                    <div>
                      <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Admin Email</div>
                      <div className="font-mono font-semibold text-purple-800 mt-0.5 flex items-center gap-1.5">
                        <Shield className="w-3.5 h-3.5 text-purple-600 shrink-0" />
                        <span>{viewingShopAdminEmail || 'Not assigned'}</span>
                      </div>
                    </div>

                    <div>
                      <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Contact Email</div>
                      <div className="font-mono text-slate-700 mt-0.5 flex items-center gap-1.5">
                        <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span>{viewingShop.email || 'None'}</span>
                      </div>
                    </div>

                    <div>
                      <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Commercial Registration (CR)</div>
                      <div className="font-mono font-semibold text-slate-800 mt-0.5">
                        {viewingShop.crNumber || 'None'}
                      </div>
                    </div>

                    <div>
                      <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">VAT Registration Number</div>
                      <div className="font-mono font-semibold text-slate-800 mt-0.5">
                        {viewingShop.vatNumber || 'None'}
                      </div>
                    </div>

                    <div>
                      <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Branch Established</div>
                      <div className="font-semibold text-slate-700 mt-0.5">
                        {viewingShop.createdAt || 'N/A'}
                      </div>
                    </div>
                  </div>

                  {/* Read-Only License Summary inside Shop Details Modal */}
                  <ReadOnlyShopLicenseCard shop={viewingShop} compact />

              {/* Real-time Business Performance */}
              <div>
                <div className="font-bold text-slate-900 mb-2 flex items-center gap-1.5 text-xs">
                  <TrendingUp className="w-4 h-4 text-purple-600" />
                  <span>Real-time Isolated Business Metrics</span>
                </div>
                {(() => {
                  const s = storage.getShopStats(viewingShop.id);
                  return (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                      <div className="p-3 bg-purple-50/50 border border-purple-200 rounded-xl text-center">
                        <div className="text-[10px] uppercase font-bold text-purple-700">Inventory Items</div>
                        <div className="text-base font-black text-purple-950 mt-0.5">{s.productsCount}</div>
                      </div>
                      <div className="p-3 bg-blue-50/50 border border-blue-200 rounded-xl text-center">
                        <div className="text-[10px] uppercase font-bold text-blue-700">Completed Sales</div>
                        <div className="text-base font-black text-blue-950 mt-0.5">{s.salesCount}</div>
                      </div>
                      <div className="p-3 bg-emerald-50/50 border border-emerald-200 rounded-xl text-center">
                        <div className="text-[10px] uppercase font-bold text-emerald-700">Sales Revenue</div>
                        <div className="text-sm font-black text-emerald-900 mt-0.5">{s.salesTotal.toFixed(3)} BHD</div>
                      </div>
                      <div className="p-3 bg-amber-50/50 border border-amber-200 rounded-xl text-center">
                        <div className="text-[10px] uppercase font-bold text-amber-700">Active Repairs</div>
                        <div className="text-base font-black text-amber-950 mt-0.5">{s.activeRepairsCount}</div>
                      </div>
                    </div>
                  );
                })()}
              </div>

              {/* Assigned Staff Members */}
              <div>
                <div className="font-bold text-slate-900 mb-2 flex items-center justify-between">
                  <span className="flex items-center gap-1.5">
                    <Users className="w-4 h-4 text-purple-600" />
                    <span>Assigned Staff Roster</span>
                  </span>
                  <span className="text-[11px] text-slate-500 font-normal">
                    {state.users.filter((u) => {
                      const uEmail = (u.email || '').trim().toLowerCase();
                      if (!isSuperAdmin && (u.role === 'super_admin' || u.id === 'usr_1' || isSuperAdminEmail(uEmail))) {
                        return false;
                      }
                      return u.shopId === viewingShop.id || (viewingShop.isMain && (!u.shopId || u.shopId === 'all'));
                    }).length} members
                  </span>
                </div>

                <div className="border border-slate-200 rounded-2xl overflow-hidden divide-y divide-slate-100 max-h-48 overflow-y-auto">
                  {state.users
                    .filter((u) => {
                      const uEmail = (u.email || '').trim().toLowerCase();
                      if (!isSuperAdmin && (u.role === 'super_admin' || u.id === 'usr_1' || isSuperAdminEmail(uEmail))) {
                        return false;
                      }
                      return u.shopId === viewingShop.id || (viewingShop.isMain && (!u.shopId || u.shopId === 'all'));
                    })
                    .map((staff) => (
                      <div key={staff.id} className="p-2.5 flex items-center justify-between hover:bg-slate-50 transition-colors">
                        <div className="flex items-center gap-2.5">
                          <div
                            className={`w-7 h-7 rounded-full ${
                              avatarByRole[staff.role] || staff.avatarColor || 'bg-blue-600'
                            } text-white flex items-center justify-center font-bold text-xs`}
                          >
                            {staff.name.charAt(0)}
                          </div>
                          <div>
                            <div className="font-bold text-slate-800 text-xs flex items-center gap-1.5">
                              <span>{staff.name}</span>
                              {staff.shopId === 'all' && (
                                <span className="text-[9px] bg-purple-100 text-purple-800 font-bold px-1.5 rounded">
                                  Global
                                </span>
                              )}
                            </div>
                            <div className="text-[10px] text-slate-400 font-mono">
                              {staff.email || `@${staff.username}`}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          {getRoleBadge(staff)}
                          <span
                            className={`px-2 py-0.5 rounded-full text-[9px] font-bold uppercase ${
                              staff.active !== false
                                ? 'bg-emerald-50 text-emerald-700'
                                : 'bg-rose-50 text-rose-700'
                            }`}
                          >
                            {staff.active !== false ? 'Active' : 'Disabled'}
                          </span>
                        </div>
                      </div>
                    ))}
                  {state.users.filter((u) => {
                    const uEmail = (u.email || '').trim().toLowerCase();
                    if (!isSuperAdmin && (u.role === 'super_admin' || u.id === 'usr_1' || isSuperAdminEmail(uEmail))) {
                      return false;
                    }
                    return u.shopId === viewingShop.id || (viewingShop.isMain && (!u.shopId || u.shopId === 'all'));
                  }).length === 0 && (
                    <div className="p-4 text-center text-xs text-slate-400">
                      No staff members assigned to this branch yet.
                    </div>
                  )}
                </div>
              </div>

              {/* Modal Actions */}
              <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                {canManageShops ? (
                  <div className="flex items-center gap-2 flex-wrap">
                    <button
                      type="button"
                      onClick={() => {
                        const target = viewingShop;
                        setViewingShop(null);
                        setCustomFeaturesModalShop(target);
                      }}
                      className="px-3 py-1.5 rounded-xl bg-purple-50 hover:bg-purple-100 text-purple-800 border border-purple-200 text-xs font-bold transition-colors cursor-pointer flex items-center gap-1.5"
                    >
                      <Sliders className="w-3.5 h-3.5" />
                      <span>Custom Features</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const target = viewingShop;
                        setViewingShop(null);
                        setLicenseModalTarget({ shop: target, mode: 'edit' });
                      }}
                      className="px-3 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 text-xs font-bold transition-colors cursor-pointer flex items-center gap-1.5"
                    >
                      <ShieldCheck className="w-3.5 h-3.5" />
                      <span>Manage License</span>
                    </button>
                    {!viewingShop.isMain && (
                      <button
                        type="button"
                        onClick={() => handleToggleShopStatus(viewingShop)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer border ${
                          viewingShop.active !== false
                            ? 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100'
                            : 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                        }`}
                      >
                        {viewingShop.active !== false ? 'Deactivate Shop' : 'Activate Shop'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        const target = viewingShop;
                        setViewingShop(null);
                        handleOpenEditShop(target);
                      }}
                      className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition-colors cursor-pointer flex items-center gap-1.5"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                      <span>Edit Shop</span>
                    </button>
                    {!viewingShop.isMain && shopBranches.length > 1 && (
                      <button
                        type="button"
                        onClick={() => {
                          const target = viewingShop;
                          setViewingShop(null);
                          setDeleteConfirmShop(target);
                        }}
                        className="px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold transition-colors cursor-pointer flex items-center gap-1.5"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Delete Shop</span>
                      </button>
                    )}
                  </div>
                ) : <div />}

                <div className="flex items-center gap-2">
                  {storage.getActiveShopId() === viewingShop.id ? (
                    <span className="px-3 py-1.5 rounded-xl bg-purple-50 text-purple-800 border border-purple-200 text-xs font-bold flex items-center gap-1.5">
                      <Check className="w-3.5 h-3.5 text-purple-600" />
                      <span>Current Active Context</span>
                    </span>
                  ) : !APP_MODE_CONFIG.singleShopUiConversionEnabled && canManageShops ? (
                    <button
                      type="button"
                      onClick={() => {
                        storage.setActiveShop(viewingShop.id);
                        setViewingShop(null);
                      }}
                      className="px-4 py-1.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold transition-all shadow-xs cursor-pointer flex items-center gap-1.5"
                    >
                      <Store className="w-3.5 h-3.5" />
                      <span>Switch to this Shop</span>
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => setViewingShop(null)}
                    className="px-4 py-1.5 rounded-xl text-slate-600 hover:bg-slate-100 font-semibold cursor-pointer"
                  >
                    Close
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  )}

      {/* Super Admin Independent Shop License Management Modal */}
      {licenseModalTarget && canManageShops && (
        <ManageShopLicenseModal
          shop={licenseModalTarget.shop}
          initialMode={licenseModalTarget.mode}
          onClose={() => setLicenseModalTarget(null)}
          onApplyUpdate={handleApplyLicenseModalUpdate}
        />
      )}

      {/* Super Admin Individual Shop Custom Features & Override Modal */}
      {customFeaturesModalShop && canManageShops && (
        <ShopCustomFeaturesModal
          shop={customFeaturesModalShop}
          onClose={() => setCustomFeaturesModalShop(null)}
          onNotify={(message, type) => setToast({ message, type })}
        />
      )}

      {/* Super Admin Edit Shop Staff Limit Modal */}
      {staffLimitModalShop && canManageShops && (
        <EditStaffLimitModal
          shop={staffLimitModalShop}
          allUsers={state.users || []}
          onClose={() => setStaffLimitModalShop(null)}
          onSave={async (cfg) => {
            const updated = storage.updateShopStaffLimit(staffLimitModalShop.id, cfg);
            if (updated) {
              try {
                await syncService.pushShopToCloud(updated);
              } catch (err) {
                console.warn('Cloud staff limit push note:', err);
              }
              const info = resolveShopStaffLimitInfo(updated, storage.getAllUsersRaw());
              setToast({
                message: `Staff limit for "${updated.name}" updated to ${info.limitDisplayLabel}.`,
                type: 'success',
              });
            }
          }}
        />
      )}

      {/* Custom Staff Role Builder Modal (Super Admin & Shop Admin) */}
      {customRolesModalOpen && canManageRoles && (
        <CustomRoleBuilderModal
          isSuperAdmin={isSuperAdmin}
          initialShopId={customRolesModalShopId}
          onClose={() => setCustomRolesModalOpen(false)}
          onNotify={(message, type) => setToast({ message, type })}
        />
      )}

      {/* Demo Data Audit & Cleanup Modal */}
      {demoCleanupModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl p-6 max-w-lg w-full shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95">
            <div className="flex items-center justify-between mb-4 pb-3 border-b border-slate-100">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-purple-50 text-purple-700 flex items-center justify-center border border-purple-200 shrink-0">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-base text-slate-900">Demo Data Audit & Cleanup</h3>
                  <p className="text-xs text-slate-500">Inspection & Data Integrity Report</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDemoCleanupModalOpen(false)}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-600 hover:bg-slate-100 cursor-pointer text-sm"
              >
                ✕
              </button>
            </div>

            {/* Safety Backup Banner */}
            <div className="p-3.5 rounded-xl bg-emerald-50/80 border border-emerald-200 text-xs mb-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-emerald-900 font-medium">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>Pre-cleanup safety backup automatically archived</span>
              </div>
              <button
                type="button"
                onClick={handleDownloadPreCleanupBackup}
                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center gap-1.5 shadow-2xs cursor-pointer shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export Backup</span>
              </button>
            </div>

            <div className="space-y-4 max-h-[60vh] overflow-y-auto pr-1">
              {/* Purged Records Section */}
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-2">
                <div className="font-bold text-slate-800 flex items-center justify-between">
                  <span>Confirmed Demo Data Removed:</span>
                  <span className="text-[11px] px-2 py-0.5 rounded-full bg-slate-200 text-slate-700 font-semibold">
                    {(demoCleanupReport?.purgedUsers.length || 0) + (demoCleanupReport?.purgedShops.length || 0)} items
                  </span>
                </div>
                {((demoCleanupReport?.purgedUsers.length || 0) === 0 && (demoCleanupReport?.purgedShops.length || 0) === 0) ? (
                  <p className="text-slate-500 text-[11px] italic">No demo users or demo shops found. System is clean!</p>
                ) : (
                  <div className="space-y-1.5">
                    {demoCleanupReport?.purgedUsers.map((u, i) => (
                      <div key={i} className="flex items-center gap-2 text-rose-700 text-[11px] bg-rose-50/60 px-2 py-1 rounded-md border border-rose-100">
                        <Trash2 className="w-3 h-3 shrink-0" />
                        <span>Demo User: {u}</span>
                      </div>
                    ))}
                    {demoCleanupReport?.purgedShops.map((s, i) => (
                      <div key={i} className="flex items-center gap-2 text-rose-700 text-[11px] bg-rose-50/60 px-2 py-1 rounded-md border border-rose-100">
                        <Store className="w-3 h-3 shrink-0" />
                        <span>Demo Shop: {s}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Preserved Genuine Records Section */}
              <div className="p-3.5 rounded-xl bg-purple-50/50 border border-purple-200 text-xs space-y-2">
                <div className="font-bold text-purple-950 flex items-center justify-between">
                  <span>Genuine Business Records Preserved:</span>
                  <span className="text-[11px] px-2 py-0.5 rounded-full bg-purple-100 text-purple-800 font-semibold">100% Intact</span>
                </div>
                <div className="space-y-1.5 text-[11px] text-slate-700">
                  <div className="flex items-center gap-2 bg-white px-2.5 py-1.5 rounded-lg border border-purple-100 font-medium">
                    <ShieldCheck className="w-3.5 h-3.5 text-purple-600 shrink-0" />
                    <span>Super Admin: gdrasel04@gmail.com (Rasel)</span>
                  </div>
                  <div className="flex items-center gap-2 bg-white px-2.5 py-1.5 rounded-lg border border-purple-100 font-medium">
                    <Building2 className="w-3.5 h-3.5 text-purple-600 shrink-0" />
                    <span>Headquarters: {(state.branches || []).find((b) => b.isMain || b.id === 'branch_1')?.name || 'No Registered Shops'}</span>
                  </div>
                  <div className="flex items-center gap-2 bg-white px-2.5 py-1.5 rounded-lg border border-purple-100 font-medium">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    <span>All real invoices, inventory items, IMEI records, and customer accounts intact</span>
                  </div>
                </div>
              </div>
            </div>

            <div className="flex justify-end pt-4 mt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setDemoCleanupModalOpen(false)}
                className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Firebase Authentication Modal */}
      <FirebaseAuthModal
        isOpen={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
      />
    </div>
  );
};
