import React, { useState, useEffect, useRef } from 'react';
import {
  Smartphone,
  MapPin,
  Clock,
  User,
  Wifi,
  PlusCircle,
  Wrench,
  ShoppingCart,
  Truck,
  Menu,
  ChevronDown,
  CheckCircle2,
  AlertTriangle,
  Shield,
  KeyRound,
  LogOut,
  Building2,
  Store,
  Globe,
  WifiOff,
  Cloud,
  RefreshCw,
  Zap,
  Sparkles,
} from 'lucide-react';
import { ModuleId, UserStaff } from '../../types';
import { useStorage } from '../../hooks/useStorage';
import { useFirebaseAuth } from '../../hooks/useFirebaseAuth';
import { useSyncStatus } from '../../hooks/useSyncStatus';
import { isSuperAdminEmail } from '../../services/authService';
import { syncService } from '../../services/syncService';
import { FirebaseAuthModal } from './FirebaseAuthModal';
import { PWAInstallButton } from './PWAInstallButton';
import { getCurrentTime12h } from '../../utils/dateUtils';
import { APP_MODE_CONFIG } from '../../config/appMode';

interface HeaderProps {
  currentModule: ModuleId;
  onNavigate: (module: ModuleId) => void;
  onOpenMobileMenu: () => void;
  onOpenNewSale?: () => void;
  onOpenQuickSale?: () => void;
  onOpenNewPurchase?: () => void;
  onRefreshData?: (message: string) => void;
  onOpenAskQuickBill?: () => void;
  isAskQuickBillOpen?: boolean;
}

export const Header: React.FC<HeaderProps> = ({
  currentModule,
  onNavigate,
  onOpenMobileMenu,
  onOpenNewSale,
  onOpenQuickSale,
  onOpenNewPurchase,
  onRefreshData,
  onOpenAskQuickBill,
  isAskQuickBillOpen,
}) => {
  const { state, metrics, storage, activeUser } = useStorage();
  const { user: firebaseUser, isAuthenticated, logout: firebaseLogout } = useFirebaseAuth();
  const sync = useSyncStatus();
  const [userDropdownOpen, setUserDropdownOpen] = useState(false);
  const [shopDropdownOpen, setShopDropdownOpen] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [currentTime, setCurrentTime] = useState(() => getCurrentTime12h());
  const [isRefreshing, setIsRefreshing] = useState(false);

  const userDropdownRef = useRef<HTMLDivElement>(null);
  const shopDropdownRef = useRef<HTMLDivElement>(null);

  // Close dropdowns when clicking outside
  useEffect(() => {
    const handleDocumentClick = (event: MouseEvent | TouchEvent) => {
      const target = event.target as Node;
      if (userDropdownRef.current && !userDropdownRef.current.contains(target)) {
        setUserDropdownOpen(false);
      }
      if (shopDropdownRef.current && !shopDropdownRef.current.contains(target)) {
        setShopDropdownOpen(false);
      }
    };

    if (userDropdownOpen || shopDropdownOpen) {
      document.addEventListener('mousedown', handleDocumentClick);
      document.addEventListener('touchstart', handleDocumentClick);
    }
    return () => {
      document.removeEventListener('mousedown', handleDocumentClick);
      document.removeEventListener('touchstart', handleDocumentClick);
    };
  }, [userDropdownOpen, shopDropdownOpen]);

  const handleRefreshData = async () => {
    if (isRefreshing) return;
    setIsRefreshing(true);
    try {
      // Safely pull latest cloud documents without duplicating transactions or enqueueing sync writes
      const res = await syncService.syncWithFirebase({ forcePull: true, manualUserTrigger: true });
      storage.notifyWithoutSync();
      if (onRefreshData) {
        onRefreshData(
          res.success
            ? 'App data safely refreshed from database.'
            : res.error || 'Local app view refreshed (cloud sync currently paused).'
        );
      }
    } catch (err) {
      console.warn('Manual refresh note:', err);
    } finally {
      setTimeout(() => {
        setIsRefreshing(false);
      }, 500);
    }
  };

  const isSuper =
    storage.isSuperAdmin(activeUser) ||
    isSuperAdminEmail(firebaseUser?.email);
  const userPermissions = storage.getUserPermissions(activeUser);
  const activeShop = storage.getActiveShop();
  const shops = storage.getShops();

  React.useEffect(() => {
    const timer = setInterval(() => {
      setCurrentTime(getCurrentTime12h());
    }, 10000);
    return () => clearInterval(timer);
  }, []);

  return (
    <header className="sticky top-0 z-30 bg-white border-b border-slate-200 shadow-xs px-4 lg:px-6 py-2.5">
      <div className="flex items-center justify-between gap-3">
        {/* Left: Mobile Toggle & Store Identity */}
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onOpenMobileMenu}
            className="lg:hidden p-2 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors focus:outline-none"
            aria-label="Open navigation menu"
          >
            <Menu className="w-5 h-5" />
          </button>

          <div className="flex items-center gap-2.5">
            {state.settings.logoUrl ? (
              <img
                src={state.settings.logoUrl}
                alt={state.settings.shopName || state.settings.storeName || 'Shop Logo'}
                className="w-9 h-9 rounded-xl object-contain bg-white border border-slate-200 shadow-xs p-0.5"
              />
            ) : (
              <div className="w-9 h-9 rounded-xl bg-blue-600 flex items-center justify-center text-white shadow-xs font-bold tracking-wider">
                <Smartphone className="w-5 h-5" />
              </div>
            )}
            <div>
              <div className="flex items-center gap-2">
                <span className="font-bold text-slate-900 text-base leading-none">
                  {state.settings.shopName || state.settings.storeName || 'QUICK BILL'}
                </span>
                <span className="hidden sm:inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                  POS Live
                </span>
              </div>
              {(Boolean(state.settings.address || state.settings.location) || Boolean(state.settings.crNumber)) && (
                <div className="flex items-center gap-1 text-xs text-slate-500 mt-0.5">
                  {Boolean(state.settings.address || state.settings.location) && (
                    <>
                      <MapPin className="w-3 h-3 text-slate-400 shrink-0" />
                      <span className="truncate max-w-[150px] sm:max-w-none">{state.settings.address || state.settings.location}</span>
                    </>
                  )}
                  {Boolean(state.settings.crNumber) && (
                    <>
                      {Boolean(state.settings.address || state.settings.location) && <span className="text-slate-300">•</span>}
                      <span className="text-slate-600 font-mono text-[11px] shrink-0">CR: {state.settings.crNumber}</span>
                    </>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Center: Quick Shortcuts (Desktop) */}
        <div className="hidden md:flex items-center gap-2">
          {userPermissions.canProcessPOS && (
            <>
              <button
                type="button"
                id="btn-header-new-sale"
                onClick={onOpenNewSale || (() => onNavigate('pos'))}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white shadow-xs transition-all cursor-pointer"
                title="Launch New Sale transaction window"
              >
                <ShoppingCart className="w-3.5 h-3.5" />
                <span>New Sale</span>
              </button>
              <button
                type="button"
                id="btn-header-quick-sale"
                onClick={onOpenQuickSale || onOpenNewSale || (() => onNavigate('pos'))}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs transition-all cursor-pointer"
                title="Launch separate Quick Sale express billing window"
              >
                <Zap className="w-3.5 h-3.5" />
                <span>Quick Sale</span>
              </button>
            </>
          )}

          {userPermissions.canManageStockAndPurchases && (
            <button
              type="button"
              id="btn-header-new-purchase"
              onClick={onOpenNewPurchase || (() => onNavigate('purchases'))}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-white shadow-xs transition-all"
              title="Launch New Purchase stock receiving window"
            >
              <Truck className="w-3.5 h-3.5 text-blue-400" />
              <span>New Purchase</span>
            </button>
          )}

          {userPermissions.canManageRepairs && (
            <button
              type="button"
              onClick={() => onNavigate('repairs')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                currentModule === 'repairs'
                  ? 'bg-amber-600 text-white shadow-sm'
                  : 'bg-amber-50 text-amber-800 hover:bg-amber-100'
              }`}
            >
              <Wrench className="w-3.5 h-3.5" />
              <span>Repair Workshop</span>
              {metrics.activeRepairsCount > 0 && (
                <span className="bg-amber-200 text-amber-900 text-[10px] px-1.5 py-0.2 rounded-full font-bold">
                  {metrics.activeRepairsCount}
                </span>
              )}
            </button>
          )}

          {userPermissions.canManageStockAndPurchases && (
            <button
              type="button"
              onClick={() => onNavigate('imei')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                currentModule === 'imei'
                  ? 'bg-purple-600 text-white shadow-sm'
                  : 'bg-purple-50 text-purple-800 hover:bg-purple-100'
              }`}
            >
              <Smartphone className="w-3.5 h-3.5" />
              <span>IMEI Hub</span>
            </button>
          )}
        </div>

        {/* Right: Cloud Sync, PWA Install, Time, Active User */}
        <div className="flex items-center gap-2.5">
          <PWAInstallButton compact />

          {/* Requirement 4: Clearly Visible Refresh Button near top of app */}
          <button
            type="button"
            id="btn-header-refresh-app"
            onClick={handleRefreshData}
            disabled={isRefreshing}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-50 hover:bg-blue-100 border border-blue-200 text-blue-800 text-xs font-bold transition-all shadow-2xs cursor-pointer disabled:opacity-50"
            title="Safely refresh shop data from database without signing out"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-blue-600 ${isRefreshing ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline font-bold">Refresh</span>
          </button>

          {onOpenAskQuickBill && (
            <button
              type="button"
              id="btn-header-ask-quick-bill"
              onClick={onOpenAskQuickBill}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                isAskQuickBillOpen
                  ? 'bg-indigo-700 border-indigo-700 text-white'
                  : 'bg-indigo-600 hover:bg-indigo-700 border-indigo-600 text-white'
              }`}
              title="Open Ask Quick Bill assistant"
            >
              <Sparkles className="w-3.5 h-3.5 text-white shrink-0" />
              <span>Ask Quick Bill</span>
            </button>
          )}

          {/* Firebase Authentication & Cloud Sync Status Indicator */}
          {(() => {
            const isSyncPaused = sync.circuitBreakerOpen;
            return (
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className={`hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs transition-colors cursor-pointer border ${
                  !sync.isOnline
                    ? 'bg-amber-50 text-amber-850 border-amber-300 hover:bg-amber-100'
                    : isSyncPaused
                    ? 'bg-rose-50 text-rose-800 border-rose-200 hover:bg-rose-100'
                    : sync.isSyncing
                    ? 'bg-blue-50 text-blue-800 border-blue-200 hover:bg-blue-100 animate-pulse'
                    : sync.pendingQueueCount > 0
                    ? 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100'
                    : sync.isSleeping
                    ? 'bg-slate-100 text-slate-600 border-slate-200 hover:bg-slate-200'
                    : isAuthenticated
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                    : 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200'
                }`}
                title={
                  !sync.isOnline
                    ? `Offline Mode: Saved in IndexedDB${sync.pendingQueueCount > 0 ? ` (${sync.pendingQueueCount} pending upload)` : ''}.`
                    : sync.circuitBreakerOpen
                    ? `Sync Circuit Breaker OPEN (${sync.circuitBreakerReason}): Auto-sync halted to protect quota.`
                    : sync.isSyncing
                    ? 'Syncing changes with Firebase Firestore...'
                    : sync.pendingQueueCount > 0
                    ? `${sync.pendingQueueCount} pending change(s) queued for Firebase sync`
                    : sync.isSleeping
                    ? 'Tab auto-slept after 2 minutes of inactivity to save cloud reads'
                    : isAuthenticated
                    ? `Firebase Connected: ${firebaseUser?.email} • Sync ready`
                    : 'Firebase Auth: Click to Sign In'
                }
              >
                {!sync.isOnline ? (
                  <WifiOff className="w-3.5 h-3.5 text-amber-600" />
                ) : isSyncPaused ? (
                  <AlertTriangle className="w-3.5 h-3.5 text-rose-600" />
                ) : sync.isSyncing ? (
                  <Cloud className="w-3.5 h-3.5 text-blue-600 animate-spin" />
                ) : (
                  <Shield
                    className={`w-3.5 h-3.5 ${
                      sync.isSleeping
                        ? 'text-slate-400'
                        : isAuthenticated
                        ? 'text-emerald-600'
                        : 'text-slate-400'
                    }`}
                  />
                )}
                <span className="font-medium text-[11px]">
                  {!sync.isOnline
                    ? sync.pendingQueueCount > 0
                      ? `Offline (${sync.pendingQueueCount} Queued)`
                      : 'Offline (IndexedDB)'
                    : sync.circuitBreakerOpen
                    ? 'Sync Paused (Breaker)'
                    : sync.isSyncing
                    ? 'Syncing...'
                    : sync.pendingQueueCount > 0
                    ? `Queued (${sync.pendingQueueCount})`
                    : sync.isSleeping
                    ? 'Sleep Mode'
                    : isAuthenticated
                    ? 'Firebase Active'
                    : 'Firebase Login'}
                </span>
              </button>
            );
          })()}

          {/* Time badge */}
          <div className="hidden lg:flex items-center gap-1 text-xs text-slate-500 font-mono bg-slate-50 px-2 py-1 rounded border border-slate-200">
            <Clock className="w-3 h-3 text-slate-400" />
            <span>{currentTime}</span>
          </div>

          {/* Single-Shop Indicator OR Multi-Shop Branch Switcher */}
          {!APP_MODE_CONFIG.singleShopUiConversionEnabled && isSuper ? (
            <div ref={shopDropdownRef} className="relative">
              <button
                type="button"
                onClick={() => setShopDropdownOpen(!shopDropdownOpen)}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-purple-200 bg-purple-50/70 hover:bg-purple-100 text-purple-900 transition-colors text-xs font-bold cursor-pointer"
                title="Switch active shop branch context (Super Admin)"
              >
                <Building2 className="w-3.5 h-3.5 text-purple-600" />
                <span className="truncate max-w-[120px] sm:max-w-[160px]">
                  {activeShop.id === 'all' ? 'All Shops (Overview)' : (activeShop.name || 'Unconfigured Shop')}
                </span>
                <ChevronDown className="w-3.5 h-3.5 text-purple-500 shrink-0" />
              </button>

              {shopDropdownOpen && (
                <div className="absolute right-0 mt-2 w-72 bg-white rounded-2xl shadow-xl border border-purple-200 py-2 z-50 animate-in fade-in zoom-in-95">
                  <div className="px-3.5 py-2 border-b border-purple-100 flex items-center justify-between">
                    <span className="text-[11px] font-bold text-purple-950 uppercase tracking-wider flex items-center gap-1.5">
                      <Building2 className="w-3.5 h-3.5 text-purple-600" />
                      Switch Active Shop
                    </span>
                    <span className="text-[10px] font-bold bg-purple-100 text-purple-800 px-1.5 py-0.5 rounded">
                      Super Admin
                    </span>
                  </div>

                  <div className="py-1 max-h-64 overflow-y-auto">
                    {/* Option: All Shops Consolidated */}
                    <button
                      type="button"
                      onClick={() => {
                        storage.setActiveShop('all');
                        setShopDropdownOpen(false);
                      }}
                      className={`w-full px-3.5 py-2 text-left text-xs flex items-center justify-between hover:bg-purple-50 transition-colors cursor-pointer ${
                        activeShop.id === 'all' ? 'bg-purple-50/80 font-bold text-purple-900' : 'text-slate-700 font-medium'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <Globe className="w-3.5 h-3.5 text-purple-600 shrink-0" />
                        <div>
                          <div>All Shops (Global Consolidated)</div>
                          <div className="text-[10px] text-slate-400 font-normal">Cross-shop inventory &amp; sales overview</div>
                        </div>
                      </div>
                      {activeShop.id === 'all' && (
                        <span className="w-2 h-2 rounded-full bg-purple-600 shrink-0"></span>
                      )}
                    </button>

                    <div className="my-1 border-t border-slate-100"></div>

                    {/* Individual Branches */}
                    {shops.length === 0 ? (
                      <div className="px-3.5 py-2.5 text-[11px] text-slate-400 italic text-center">
                        No shop branches registered yet (0 shops)
                      </div>
                    ) : (
                      shops.map((shop) => {
                        const isSelected = activeShop.id === shop.id;
                        return (
                          <button
                            key={shop.id}
                            type="button"
                            onClick={() => {
                              storage.setActiveShop(shop.id);
                              setShopDropdownOpen(false);
                            }}
                            className={`w-full px-3.5 py-2 text-left text-xs flex items-center justify-between hover:bg-purple-50 transition-colors cursor-pointer ${
                              isSelected ? 'bg-purple-50/80 font-bold text-purple-900' : 'text-slate-700 font-medium'
                            }`}
                          >
                            <div className="flex items-center gap-2 truncate">
                              <Store className="w-3.5 h-3.5 text-purple-600 shrink-0" />
                              <div className="truncate">
                                <div className="truncate flex items-center gap-1.5">
                                  <span>{shop.name || 'Unconfigured Default Shop'}</span>
                                  {shop.isMain && (
                                    <span className="text-[9px] font-bold px-1 rounded bg-purple-100 text-purple-800">Primary</span>
                                  )}
                                  {!shop.isMain && typeof shop.slotNumber === 'number' && (
                                    <span className="text-[9px] font-bold px-1 rounded bg-slate-100 text-slate-700">Slot {shop.slotNumber}</span>
                                  )}
                                </div>
                                <div className="text-[10px] text-slate-400 font-normal truncate">{shop.location || 'No address configured'}</div>
                              </div>
                            </div>
                            {isSelected && (
                              <span className="w-2 h-2 rounded-full bg-purple-600 shrink-0"></span>
                            )}
                          </button>
                        );
                      })
                    )}
                  </div>

                  <div className="px-3.5 pt-2 border-t border-purple-100">
                    <button
                      type="button"
                      onClick={() => {
                        setShopDropdownOpen(false);
                        onNavigate('users');
                      }}
                      className="w-full py-1 text-center text-[11px] font-semibold text-purple-700 hover:text-purple-900 hover:underline cursor-pointer"
                    >
                      Manage Shop Branches →
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div
              className="hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-slate-100 border border-slate-200 text-slate-700 text-xs font-semibold"
              title={APP_MODE_CONFIG.singleShopUiConversionEnabled ? `${APP_MODE_CONFIG.primaryShopName} (${APP_MODE_CONFIG.primaryShopId})` : 'Assigned Shop Branch'}
            >
              <Store className="w-3.5 h-3.5 text-blue-600 shrink-0" />
              <span className="truncate max-w-[150px]">
                {activeShop.id === 'all' ? APP_MODE_CONFIG.primaryShopName : (activeShop.name || APP_MODE_CONFIG.primaryShopName)}
              </span>
            </div>
          )}

          {/* User Profile / Switcher Dropdown */}
          <div ref={userDropdownRef} className="relative">
            <button
              type="button"
              onClick={() => setUserDropdownOpen(!userDropdownOpen)}
              className="flex items-center gap-2 p-1.5 rounded-xl hover:bg-slate-100 transition-colors text-left"
            >
              <div className={`w-8 h-8 rounded-full ${activeUser.avatarColor} text-white flex items-center justify-center font-bold text-xs shadow-xs relative`}>
                {activeUser.name.charAt(0)}
                {isAuthenticated && (
                  <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-500 border-2 border-white" title="Firebase Authenticated"></span>
                )}
              </div>
              <div className="hidden sm:block text-left">
                <div className="text-xs font-bold text-slate-900 leading-tight">
                  {activeUser.name.split(' ')[0]}
                </div>
                <div className="text-[10px] uppercase font-semibold tracking-wider text-slate-500">
                  {storage.getUserPermissions(activeUser).roleLabel}
                </div>
              </div>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
            </button>

            {userDropdownOpen && (
              <div className="absolute right-0 mt-2 w-64 bg-white rounded-xl shadow-lg border border-slate-200 py-2 z-50 animate-in fade-in zoom-in-95">
                <div className="px-3 py-2 border-b border-slate-100 text-xs">
                  <div className="font-bold text-slate-800">{activeUser.name}</div>
                  <div className="text-slate-500 text-[11px]">{activeUser.email}</div>
                  <div className="mt-1 inline-block px-1.5 py-0.5 rounded text-[10px] font-semibold bg-blue-100 text-blue-800 uppercase">
                    Role: {storage.getUserPermissions(activeUser).roleLabel}
                  </div>
                </div>

                {/* Firebase Authentication Section */}
                <div className="px-3 py-2 border-b border-slate-100 bg-slate-50/60">
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-[10px] uppercase font-bold text-slate-500 flex items-center gap-1">
                      <Shield className="w-3 h-3 text-orange-500" />
                      Firebase Auth
                    </span>
                    <span
                      className={`text-[9px] font-bold px-1.5 py-0.2 rounded-full ${
                        isAuthenticated
                          ? 'bg-emerald-100 text-emerald-700'
                          : 'bg-slate-200 text-slate-600'
                      }`}
                    >
                      {isAuthenticated ? 'Connected' : 'Offline'}
                    </span>
                  </div>
                  {isAuthenticated && firebaseUser ? (
                    <div className="space-y-1.5">
                      <div className="text-[11px] text-slate-600 font-mono truncate">
                        {firebaseUser.email}
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            firebaseLogout();
                            setUserDropdownOpen(false);
                          }}
                          className="w-full flex items-center justify-center gap-1.5 py-1 px-2 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 text-[11px] font-bold border border-rose-200 transition-colors"
                        >
                          <LogOut className="w-3 h-3" />
                          <span>Sign Out</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div>
                      <button
                        type="button"
                        onClick={() => {
                          setAuthModalOpen(true);
                          setUserDropdownOpen(false);
                        }}
                        className="w-full flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-[11px] font-bold shadow-xs transition-colors"
                      >
                        <KeyRound className="w-3 h-3" />
                        <span>Sign In (Firebase)</span>
                      </button>
                    </div>
                  )}
                </div>

                {(isSuper || activeUser.role === 'admin') && (() => {
                  const switchableStaff = isSuper
                    ? state.staff
                    : state.staff.filter((s) => {
                        const sEmail = (s.email || '').trim().toLowerCase();
                        const isSuperAccount =
                          sEmail === 'gdrasel04@gmail.com' ||
                          (s.role === 'super_admin' && sEmail === 'gdrasel04@gmail.com') ||
                          s.shopId === 'all';
                        return !isSuperAccount && (s.shopId === activeUser.shopId || !s.shopId);
                      });

                  if (switchableStaff.length <= 1) return null;

                  return (
                    <div className="py-1">
                      <div className="px-3 py-1 text-[11px] font-semibold text-slate-400 uppercase">
                        Switch Active Staff
                      </div>
                      {switchableStaff.map((staff) => {
                        const isDisabled = staff.active === false || storage.isUserShopDeactivated(staff);
                        return (
                          <button
                            key={staff.id}
                            type="button"
                            disabled={isDisabled}
                            onClick={() => {
                              if (isDisabled) return;
                              storage.setActiveUser(staff.id);
                              setUserDropdownOpen(false);
                            }}
                            className={`w-full flex items-center justify-between px-3 py-1.5 text-xs text-left transition-colors ${
                              isDisabled
                                ? 'opacity-40 cursor-not-allowed bg-slate-50 text-slate-400'
                                : staff.id === activeUser.id
                                ? 'bg-blue-50/60 font-semibold text-blue-700'
                                : 'text-slate-700 hover:bg-slate-50'
                            }`}
                          >
                            <div className="flex items-center gap-2">
                              <span className={`w-2 h-2 rounded-full ${staff.avatarColor}`}></span>
                              <span>{staff.name}</span>
                              {isDisabled && (
                                <span className="text-[9px] bg-rose-100 text-rose-700 font-bold px-1.5 py-0.2 rounded">
                                  Disabled
                                </span>
                              )}
                            </div>
                            <span className="text-[10px] text-slate-400 capitalize">
                              {storage.getUserPermissions(staff).roleLabel}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  );
                })()}

                {userPermissions.canManageSettings && (
                  <div className="border-t border-slate-100 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        onNavigate('settings');
                        setUserDropdownOpen(false);
                      }}
                      className="w-full text-left px-3 py-1.5 text-xs text-slate-700 hover:bg-slate-50"
                    >
                      Store Settings
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Firebase Authentication Modal */}
      <FirebaseAuthModal
        isOpen={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
      />
    </header>
  );
};
