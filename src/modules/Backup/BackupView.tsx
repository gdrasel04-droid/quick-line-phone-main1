import React, { useState, useEffect } from 'react';
import {
  Database,
  Download,
  Upload,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  FileJson,
  Cloud,
  HardDrive,
  Wifi,
  WifiOff,
  Layers,
  ShieldCheck,
  ShieldAlert,
  Lock,
} from 'lucide-react';
import { useStorage } from '../../hooks/useStorage';
import { useSyncStatus } from '../../hooks/useSyncStatus';
import { syncService } from '../../services/syncService';
import { idbStorage, IDBDiagnostics } from '../../services/idbStorage';
import { pwaService, PWAOfflineStatus } from '../../services/pwaService';
import { PWAInstallButton } from '../../components/common/PWAInstallButton';
import { CleanOldCloudModal } from '../../components/modals/CleanOldCloudModal';
import { FIRESTORE_UPGRADE_URL, FIRESTORE_PRICING_URL } from '../../firebase';

export const BackupView: React.FC = () => {
  const { state, storage } = useStorage();
  const sync = useSyncStatus();
  const planAllowsJsonBackup = storage.hasFeatureAccess('action.backup_json_export_import');
  const roleAllowsJsonBackup = storage.hasSpecialPermission('exportRestoreBackups');
  const canExportImportJson = planAllowsJsonBackup && roleAllowsJsonBackup;

  const [restoreMessage, setRestoreMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [cloudEndpoint, setCloudEndpoint] = useState(
    state.cloudConfig?.apiEndpoint || ''
  );
  const [syncStatus, setSyncStatus] = useState<string | null>(null);
  const [idbDiag, setIdbDiag] = useState<IDBDiagnostics>(() => idbStorage.getDiagnostics());
  const [pwaStatus, setPwaStatus] = useState<PWAOfflineStatus>(() => pwaService.getStatus());
  const [checkingCache, setCheckingCache] = useState(false);
  const [showCleanOldCloudModal, setShowCleanOldCloudModal] = useState(false);

  useEffect(() => {
    const unsubIdb = idbStorage.subscribe((diag) => setIdbDiag(diag));
    const unsubPwa = pwaService.subscribe((st) => setPwaStatus(st));
    void idbStorage.refreshDiagnostics();
    void pwaService.checkStatus();
    return () => {
      unsubIdb();
      unsubPwa();
    };
  }, []);

  // Export state to JSON file
  const handleDownloadBackup = () => {
    const dataStr = storage.exportData();
    const blob = new Blob([dataStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const dateStr = new Date().toISOString().split('T')[0];
    const link = document.createElement('a');
    link.href = url;
    link.download = `QuickLinePhone_Backup_${dateStr}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  // Import JSON file
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    setRestoreMessage(null);
    setErrorMessage(null);
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const text = evt.target?.result as string;
        const success = storage.importData(text);
        if (success) {
          setRestoreMessage('System state successfully restored from backup file and mirrored to IndexedDB!');
        } else {
          setErrorMessage('Invalid JSON format or missing core tables.');
        }
      } catch {
        setErrorMessage('Failed to read or parse backup file.');
      }
    };
    reader.readAsText(file);
  };

  const handleTestCloudSync = async () => {
    if (!navigator.onLine) {
      setSyncStatus(
        `Offline mode: Local ${idbDiag.isAvailable ? 'IndexedDB' : 'localStorage'} is active (${sync.pendingQueueCount} pending operation(s) queued).`
      );
      return;
    }
    setSyncStatus('Checking Firestore connection and syncing...');
    try {
      const res = await syncService.syncWithFirebase({ forcePull: true, manualUserTrigger: true });
      await idbStorage.refreshDiagnostics();
      if (res.success) {
        setSyncStatus('Firebase Cloud Sync Complete: Local IndexedDB and Firestore are synchronized.');
      } else {
        setSyncStatus(`Sync Paused/Deferred: Local data safe in ${idbDiag.isAvailable ? 'IndexedDB' : 'localStorage'}. ${res.error || 'Queued.'}`);
      }
    } catch (e: any) {
      setSyncStatus(`Sync Deferred: Local data safe. ${e?.message || 'Auto-sync paused.'}`);
    }
  };

  const handleResetCircuitBreaker = () => {
    const res = syncService.resetCircuitBreaker({ triggerSync: true });
    if (res.success) {
      setSyncStatus('Sync Circuit Breaker cleared — flushing pending queue to Firestore...');
      setErrorMessage(null);
    } else {
      setErrorMessage(res.error || 'Unable to reset Sync Circuit Breaker.');
    }
  };

  const handleRefreshOfflineCache = async () => {
    setCheckingCache(true);
    try {
      await pwaService.refreshOfflineCache();
      await idbStorage.refreshDiagnostics();
    } finally {
      setCheckingCache(false);
    }
  };

  return (
    <div className="space-y-5 pb-12 max-w-4xl">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl lg:text-2xl font-black text-slate-900 tracking-tight">
            Backup, Restore &amp; Database Architecture
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Live IndexedDB offline persistence diagnostics, Service Worker cache health, JSON export/restore, and Firebase sync telemetry
          </p>
        </div>
        <PWAInstallButton />
      </div>

      {restoreMessage && (
        <div className="p-3 bg-emerald-100 border border-emerald-300 rounded-xl text-xs font-bold text-emerald-900 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          <span>{restoreMessage}</span>
        </div>
      )}

      {errorMessage && (
        <div className="p-3 bg-rose-100 border border-rose-300 rounded-xl text-xs font-bold text-rose-900 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-rose-600" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Backup & Restore Action Panels */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {/* Export Card */}
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-4">
          <div className="flex items-center gap-2 pb-2 border-b border-slate-100">
            <Download className="w-4 h-4 text-blue-600" />
            <h3 className="font-bold text-sm text-slate-900">Export System Backup</h3>
          </div>

          <p className="text-xs text-slate-600 leading-relaxed">
            Download a full snapshot of all products, IMEI serial logs, accessories, invoices, repair tickets, customer records, supplier dues, and expenses as a single JSON archive.
          </p>

          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1 font-mono text-slate-600">
            <div>• Products in Catalog: {state.products.length}</div>
            <div>• IMEI Handsets Tracked: {state.imeiPhones.length}</div>
            <div>• Sales Invoices: {state.sales.length}</div>
            <div>• Repair Tickets: {state.repairs.length}</div>
            <div>• Customer Accounts: {state.customers.length}</div>
          </div>

          <button
            type="button"
            disabled={!canExportImportJson}
            onClick={handleDownloadBackup}
            className="w-full py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:bg-slate-200 disabled:text-slate-500 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-xs transition-all active:scale-98 cursor-pointer disabled:cursor-not-allowed"
          >
            <FileJson className="w-4 h-4" />
            <span>
              {canExportImportJson
                ? 'Download Full Backup File (.json)'
                : !planAllowsJsonBackup
                ? 'JSON Export Locked on Plan'
                : 'Backup Export Disabled for Your Role'}
            </span>
          </button>
        </div>

        {/* Restore Card */}
        <div className={`bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-4 ${!canExportImportJson ? 'opacity-65 pointer-events-none' : ''}`}>
          <div className="flex items-center gap-2 pb-2 border-b border-slate-100">
            <Upload className="w-4 h-4 text-purple-600" />
            <h3 className="font-bold text-sm text-slate-900">Restore from Backup</h3>
          </div>

          <p className="text-xs text-slate-600 leading-relaxed">
            Upload a previously saved <code className="bg-slate-100 px-1 py-0.5 rounded font-mono">.json</code> backup file to restore complete inventory, customers, and invoice ledger.
          </p>

          <div className="border-2 border-dashed border-slate-300 hover:border-purple-400 rounded-xl p-4 text-center cursor-pointer transition-colors bg-slate-50/50">
            <input
              type="file"
              accept=".json"
              onChange={handleFileUpload}
              className="hidden"
              id="backup-file-input"
            />
            <label htmlFor="backup-file-input" className="cursor-pointer block">
              <Upload className="w-8 h-8 text-purple-500 mx-auto mb-2" />
              <div className="text-xs font-bold text-slate-800">
                Click or Drag Backup JSON here
              </div>
              <div className="text-[11px] text-slate-400 mt-1">Supports QUICK BILL / QuickLinePhone JSON</div>
            </label>
          </div>

          <div className="text-[11px] text-slate-400 text-center">
            * Restoring updates both IndexedDB stores and the localStorage mirror immediately.
          </div>
        </div>
      </div>

      {/* Live Local Storage, IndexedDB & PWA Offline Diagnostics */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <Database className="w-4 h-4 text-emerald-600" />
            <h3 className="font-bold text-sm text-slate-900">
              Live Offline Database, PWA App Shell &amp; Cloud Sync Health
            </h3>
          </div>
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
              sync.isOnline
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : 'bg-amber-50 text-amber-800 border-amber-200'
            }`}
          >
            {sync.isOnline ? (
              <>
                <Wifi className="w-3 h-3" />
                <span>Online</span>
              </>
            ) : (
              <>
                <WifiOff className="w-3 h-3" />
                <span>Offline</span>
              </>
            )}
          </span>
        </div>

        {/* Live Fact Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-500 uppercase">
              <HardDrive className="w-3.5 h-3.5 text-blue-600" />
              <span>Active Storage Driver</span>
            </div>
            <div className="font-mono font-bold text-slate-800 break-words">
              {idbDiag.driverName}
            </div>
            <div className="text-[11px] text-slate-500">
              IndexedDB:{' '}
              <span className={idbDiag.isAvailable ? 'text-emerald-700 font-bold' : 'text-rose-700 font-bold'}>
                {idbDiag.isAvailable ? 'Available & Active' : 'Unavailable (Fallback)'}
              </span>
            </div>
            {idbDiag.error && (
              <div className="text-[10px] text-rose-600 font-medium">{idbDiag.error}</div>
            )}
          </div>

          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-500 uppercase">
              <Layers className="w-3.5 h-3.5 text-purple-600" />
              <span>Shop Data Isolation</span>
            </div>
            <div className="font-bold text-slate-800">
              {idbDiag.partitionCount} Isolated Shop Partition{idbDiag.partitionCount === 1 ? '' : 's'}
            </div>
            <div className="text-[11px] font-mono text-slate-500 truncate" title={idbDiag.partitionShopIds.join(', ')}>
              IDs: {idbDiag.partitionShopIds.length > 0 ? idbDiag.partitionShopIds.join(', ') : 'None yet'}
            </div>
            <div className="text-[11px] text-slate-500">
              Active Shop Scope: <span className="font-mono font-bold text-slate-700">{storage.getActiveShopId()}</span>
            </div>
          </div>

          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-500 uppercase">
              <Cloud className="w-3.5 h-3.5 text-emerald-600" />
              <span>Firebase Sharded Sync</span>
            </div>
            <div className="font-bold text-slate-800">
              Pending Queue:{' '}
              <span className={sync.pendingQueueCount > 0 ? 'text-amber-700' : 'text-emerald-700'}>
                {sync.pendingQueueCount} operation{sync.pendingQueueCount === 1 ? '' : 's'}
              </span>
            </div>
            <div className="text-[11px] text-slate-600">
              Architecture:{' '}
              <span className="font-mono font-bold text-slate-800">
                {sync.snapshotArchitecture === 'sharded_v2' ? `Sharded v${sync.schemaVersion}` : `Legacy v${sync.schemaVersion}`}
              </span>
              {sync.activeShardsCount > 0 && (
                <span className="text-slate-500">
                  {' '}
                  • {sync.activeShardsCount} shard{sync.activeShardsCount === 1 ? '' : 's'} (max {(sync.largestShardBytes / 1024).toFixed(1)} KB / 1,024 KB)
                </span>
              )}
            </div>
            <div className="text-[11px] text-slate-500">
              Last Manifest Published:{' '}
              <span className="font-mono text-slate-700">
                {sync.lastManifestPublishedAt
                  ? new Date(sync.lastManifestPublishedAt).toLocaleString()
                  : sync.lastSyncTime
                  ? sync.lastSyncTime.toLocaleString()
                  : 'Pending first cloud sync'}
              </span>
            </div>
            <div className="text-[10px] font-mono text-slate-500">
              Session Reads: {sync.sessionCloudReads} • Writes: {sync.sessionCloudWrites} • Skipped: {sync.skippedRedundantReads}
            </div>
          </div>
        </div>

        {/* Service Worker / Offline Cache Status */}
        <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-col gap-3 text-xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-1.5 font-bold text-slate-800">
                <ShieldCheck
                  className={`w-4 h-4 ${
                    pwaStatus.runtimeContext === 'desktop_app' || pwaStatus.offlineCacheReady
                      ? 'text-emerald-600'
                      : pwaStatus.runtimeContext === 'dev_preview'
                      ? 'text-sky-600'
                      : 'text-amber-600'
                  }`}
                />
                <span>
                  Offline App Shell &amp; Service Worker:{' '}
                  <span
                    className={
                      pwaStatus.runtimeContext === 'desktop_app' || pwaStatus.offlineCacheReady
                        ? 'text-emerald-700'
                        : pwaStatus.runtimeContext === 'dev_preview'
                        ? 'text-sky-700'
                        : 'text-amber-700'
                    }
                  >
                    {pwaStatus.runtimeContext === 'desktop_app'
                      ? 'Verified Ready (Desktop App Bundled Shell)'
                      : pwaStatus.runtimeContext === 'dev_preview'
                      ? 'Preview Mode (Active in Production Builds)'
                      : !pwaStatus.supported
                      ? 'Unsupported Browser Context'
                      : pwaStatus.offlineCacheReady
                      ? `Verified Ready (${pwaStatus.cachedAssetCount} cached assets)`
                      : `Incomplete: ${pwaStatus.registrationState} (${pwaStatus.cachedAssetCount} cached assets)`}
                  </span>
                </span>
              </div>
              <div className="text-[11px] text-slate-500">
                {pwaStatus.runtimeContext === 'desktop_app' ? (
                  <>
                    Desktop bundled offline resources active
                    {pwaStatus.lastCheckedAt ? ` • Verified: ${new Date(pwaStatus.lastCheckedAt).toLocaleTimeString()}` : ''}
                  </>
                ) : pwaStatus.runtimeContext === 'dev_preview' ? (
                  <>
                    Service Worker caching is intentionally paused in development preview so live edits load cleanly, and activates automatically in production builds.
                    {pwaStatus.lastCheckedAt ? ` • Checked: ${new Date(pwaStatus.lastCheckedAt).toLocaleTimeString()}` : ''}
                  </>
                ) : (
                  <>
                    SW Controller: {pwaStatus.controllerActive ? 'Controlling page' : 'Not yet active (reload once if freshly installed)'}
                    {pwaStatus.lastCheckedAt ? ` • Verified: ${new Date(pwaStatus.lastCheckedAt).toLocaleTimeString()}` : ''}
                    {pwaStatus.error ? ` • Notice: ${pwaStatus.error}` : ''}
                  </>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={handleRefreshOfflineCache}
              disabled={checkingCache}
              className="px-3 py-1.5 rounded-xl bg-white hover:bg-slate-100 border border-slate-300 text-slate-800 text-xs font-bold flex items-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${checkingCache ? 'animate-spin' : ''}`} />
              <span>Verify Offline Cache</span>
            </button>
          </div>

          {pwaStatus.supported && pwaStatus.runtimeContext !== 'dev_preview' && (
            <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-slate-200/70 text-[11px]">
              {[
                { label: 'HTML Shell', ok: pwaStatus.assetChecks.indexHtml },
                { label: 'Manifest', ok: pwaStatus.assetChecks.manifest },
                { label: 'App JS', ok: pwaStatus.assetChecks.appScripts },
                { label: 'CSS Styles', ok: pwaStatus.assetChecks.styles },
                { label: 'App Icons', ok: pwaStatus.assetChecks.icons },
              ].map((chk) => (
                <span
                  key={chk.label}
                  className={`px-2 py-0.5 rounded-md border font-semibold ${
                    chk.ok
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : 'bg-amber-50 text-amber-800 border-amber-200'
                  }`}
                >
                  {chk.ok ? '✓' : '✗'} {chk.label}
                </span>
              ))}
            </div>
          )}

          {pwaStatus.runtimeContext === 'production_web' && pwaStatus.missingAssets.length > 0 && (
            <div className="text-[11px] font-mono text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5 break-all">
              Missing essential cached resources: {pwaStatus.missingAssets.slice(0, 6).join(', ')}
              {pwaStatus.missingAssets.length > 6 ? ` (+${pwaStatus.missingAssets.length - 6} more)` : ''}
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Last IndexedDB Local Write
            </label>
            <div className="p-2 rounded-xl bg-slate-100 border border-slate-200 font-mono text-xs text-slate-700">
              {idbDiag.lastPersistedAt
                ? new Date(idbDiag.lastPersistedAt).toLocaleString()
                : 'Pending initial persistence'}
            </div>
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Cloud Sync REST / Firestore Endpoint (Optional Override)
            </label>
            <input
              type="text"
              value={cloudEndpoint}
              onChange={(e) => setCloudEndpoint(e.target.value)}
              placeholder="Default: Firebase Firestore Project Endpoint"
              className="w-full px-3 py-2 border border-slate-300 rounded-xl font-mono text-xs"
            />
          </div>
        </div>

        {/* Sync Circuit Breaker Diagnostics */}
        <div
          className={`p-3.5 rounded-xl border text-xs space-y-2 ${
            sync.circuitBreakerOpen
              ? 'bg-amber-50/90 border-amber-300 text-amber-950'
              : 'bg-emerald-50/60 border-emerald-200 text-emerald-950'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="font-bold flex items-center gap-1.5">
              {sync.circuitBreakerOpen ? (
                <Lock className="w-4 h-4 text-amber-700 shrink-0" />
              ) : (
                <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
              )}
              <span>
                Sync Circuit Breaker:{' '}
                {sync.circuitBreakerOpen
                  ? `OPEN (${sync.circuitBreakerReason || 'halted'})`
                  : 'CLOSED (Quota Guard Armed)'}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-[10px] font-mono">
              <span className="px-2 py-0.5 rounded bg-white/80 border border-slate-200 font-bold">
                Tab Role: {sync.isLeaderTab ? 'Leader Tab' : 'Standby Tab'}
              </span>
              <span className="px-2 py-0.5 rounded bg-white/80 border border-slate-200 font-bold">
                {sync.isSleeping ? 'Auto-Sleep: ON (Saving Reads)' : 'Auto-Sleep: 2m Idle'}
              </span>
              {sync.pendingQueueCount > 0 && (
                <span className="px-2 py-0.5 rounded bg-white/80 border border-amber-300 font-bold text-amber-900">
                  {sync.pendingQueueCount} Queued
                </span>
              )}
            </div>
          </div>

          {sync.circuitBreakerOpen && (
            <div className="space-y-1.5">
              <div className="text-[11px] font-mono text-rose-900 bg-white/80 border border-rose-200 rounded-lg px-2.5 py-1.5 break-words">
                {sync.circuitBreakerMessage || 'Automatic Firestore sync paused due to previous quota/permission/timeout failure.'}
                {sync.circuitBreakerCooldownUntil && (
                  <span className="block text-[10px] text-slate-600 mt-0.5">
                    Cooldown window until: {new Date(sync.circuitBreakerCooldownUntil).toLocaleString()}
                  </span>
                )}
              </div>
              {sync.circuitBreakerReason === 'quota_exceeded' && (
                <div className="p-2.5 rounded-lg bg-white/90 border border-amber-300 text-[11px] text-slate-800 space-y-1.5">
                  <p className="leading-relaxed">
                    <strong>Firestore Daily Free-Tier Write Quota Reached:</strong> All local sales, stock, and invoices continue saving safely in IndexedDB. Free daily Spark limits reset at{' '}
                    <strong>midnight Pacific Time</strong>.
                  </p>
                  <div className="flex flex-wrap items-center gap-3">
                    <a
                      href={FIRESTORE_UPGRADE_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-bold text-blue-700 hover:text-blue-800 underline"
                    >
                      Upgrade Firestore Database in Firebase Console
                    </a>
                    <a
                      href={FIRESTORE_PRICING_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-slate-600 hover:text-slate-800 underline"
                    >
                      Spark Plan Quota Limits
                    </a>
                  </div>
                </div>
              )}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] text-amber-900">
                  All background periodic timers, auto-retries, and real-time write cascades are halted.
                </span>
                <button
                  type="button"
                  onClick={handleResetCircuitBreaker}
                  className="px-3 py-1.5 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-[11px] font-bold cursor-pointer shrink-0"
                  title="Manually clear Sync Circuit Breaker after Firestore quota recovers"
                >
                  Reset Circuit Breaker &amp; Re-Enable Sync
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-2">
          {syncStatus ? (
            <span className="text-xs text-blue-700 font-semibold">{syncStatus}</span>
          ) : sync.circuitBreakerOpen ? (
            <span className="text-xs text-rose-700 font-semibold">
              Sync Circuit Breaker OPEN ({sync.circuitBreakerReason}) • Zero background Firestore writes occurring.
            </span>
          ) : sync.error ? (
            <span className="text-xs text-rose-600 font-semibold">Last Sync Notice: {sync.error}</span>
          ) : (
            <span className="text-xs text-slate-500">
              IndexedDB auto-save active • Queued edits sync only when genuine changes exist
            </span>
          )}

          {(() => {
            const isHardBreakerLock =
              sync.circuitBreakerOpen &&
              sync.circuitBreakerReason !== 'timeout' &&
              sync.circuitBreakerReason !== 'repeated_failures';
            return (
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={sync.isSyncing}
                  onClick={() => setShowCleanOldCloudModal(true)}
                  title="Open date-range protected cleanup tool for historical Invoices or Inventory Stock"
                  className="px-3.5 py-2 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 disabled:bg-slate-100 disabled:border-slate-200 disabled:text-slate-400 text-amber-900 text-xs font-bold transition-all cursor-pointer disabled:cursor-not-allowed flex items-center gap-1.5"
                >
                  <ShieldAlert className="w-3.5 h-3.5" />
                  <span>Clean Old Cloud</span>
                </button>
                <button
                  type="button"
                  disabled={isHardBreakerLock}
                  onClick={handleTestCloudSync}
                  className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:bg-slate-300 disabled:text-slate-600 text-white text-xs font-bold transition-all cursor-pointer disabled:cursor-not-allowed"
                >
                  {isHardBreakerLock
                    ? 'Sync Paused (Circuit Breaker Open)'
                    : sync.circuitBreakerOpen
                    ? 'Retry Sync Now'
                    : 'Check Sync Health / Sync Now'}
                </button>
              </div>
            );
          })()}
        </div>
        <p className="text-[11px] text-slate-500">
          <strong>Clean Old Cloud</strong> lets you permanently delete old Invoices or Inventory Stock separately by Date Range with step-by-step confirmation warnings.
        </p>
      </div>

      {/* Protected Clean Old Cloud Wizard (Entry Warning -> Separate Invoice/Stock -> Date Range -> 2 Final Warnings) */}
      <CleanOldCloudModal
        isOpen={showCleanOldCloudModal}
        isSuperAdmin={storage.isSuperAdmin()}
        onClose={() => setShowCleanOldCloudModal(false)}
        onDownloadBackup={handleDownloadBackup}
        onCompleted={(msg) => {
          setErrorMessage(null);
          setRestoreMessage(msg);
          setSyncStatus(msg);
          void idbStorage.refreshDiagnostics();
        }}
        onError={(errMsg) => {
          setErrorMessage(errMsg);
          setSyncStatus(errMsg);
        }}
      />

    </div>
  );
};
