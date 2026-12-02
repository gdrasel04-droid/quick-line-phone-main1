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
  Trash2,
  Play,
  RotateCcw,
  XCircle,
  Clock,
  Lock,
  Shield,
} from 'lucide-react';
import { useStorage } from '../../hooks/useStorage';
import { useSyncStatus } from '../../hooks/useSyncStatus';
import { useFirebaseAuth } from '../../hooks/useFirebaseAuth';
import {
  syncService,
  CleanResetResult,
  CleanResetProgress,
  CleanResetStageInfo,
} from '../../services/syncService';
import { idbStorage, IDBDiagnostics } from '../../services/idbStorage';
import { pwaService, PWAOfflineStatus } from '../../services/pwaService';
import { PWAInstallButton } from '../../components/common/PWAInstallButton';
import { FirebaseAuthModal } from '../../components/common/FirebaseAuthModal';

export const BackupView: React.FC = () => {
  const { state, storage } = useStorage();
  const sync = useSyncStatus();
  const { user: firebaseUser, isAuthenticated: isFirebaseSignedIn } = useFirebaseAuth();
  const [authModalOpen, setAuthModalOpen] = useState(false);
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
  const [cleanResetModalOpen, setCleanResetModalOpen] = useState(false);
  const [cleanResetConfirmText, setCleanResetConfirmText] = useState('');
  const [isRunningCleanReset, setIsRunningCleanReset] = useState(() => syncService.isCleanResetRunning());
  const [cleanResetStep, setCleanResetStep] = useState('');
  const [cleanResetProgress, setCleanResetProgress] = useState<CleanResetProgress | null>(() =>
    syncService.getCleanResetProgressSnapshot()
  );
  const [cleanResetResult, setCleanResetResult] = useState<CleanResetResult | null>(null);
  const isSuperAdmin = storage.isSuperAdmin();
  const verificationCounts = storage.getCleanDataVerificationCounts();
  const existingResetCheckpoint = syncService.getCleanResetCheckpoint();
  const hasPausedCheckpoint = Boolean(existingResetCheckpoint && !existingResetCheckpoint.completed);
  const resetLockActive = syncService.isResetLockActive();
  const firebaseAuthEmail = (firebaseUser?.email || '').trim().toLowerCase();
  const isFirebaseSuperAdminSignedIn = isFirebaseSignedIn && firebaseAuthEmail === 'gdrasel04@gmail.com';

  useEffect(() => {
    const unsubIdb = idbStorage.subscribe((diag) => setIdbDiag(diag));
    const unsubPwa = pwaService.subscribe((st) => setPwaStatus(st));
    const unsubSync = syncService.subscribe(() => {
      setIsRunningCleanReset(syncService.isCleanResetRunning());
      const snap = syncService.getCleanResetProgressSnapshot();
      setCleanResetProgress(snap);
    });
    void idbStorage.refreshDiagnostics();
    void pwaService.checkStatus();
    return () => {
      unsubIdb();
      unsubPwa();
      unsubSync();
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
    const res = syncService.resetCircuitBreaker();
    if (res.success) {
      setSyncStatus(
        sync.legacyQueueProtected
          ? `Circuit Breaker cleared. Preserved ${sync.pendingQueueCount} queued ops remain protected until Phase 2B Fresh Start.`
          : 'Sync Circuit Breaker cleared and real-time listeners re-armed.'
      );
      setErrorMessage(null);
    } else {
      setErrorMessage(res.error || 'Cannot reset Circuit Breaker while Reset Lock is active.');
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

  const executeCleanResetFlow = async (mode: 'start_fresh' | 'resume') => {
    if (isRunningCleanReset || syncService.isCleanResetRunning()) {
      return;
    }
    if (mode === 'start_fresh' && cleanResetConfirmText.trim().toUpperCase() !== 'RESET') {
      setErrorMessage('Please type RESET to confirm the complete clean data reset.');
      return;
    }
    syncService.activateResetLock(existingResetCheckpoint?.resetId || `lock_${Date.now()}`);
    setErrorMessage(null);
    setRestoreMessage(null);
    setIsRunningCleanReset(true);
    setCleanResetStep(
      mode === 'resume'
        ? 'Reset lock active (queue uploads blocked). Resuming from last verified checkpoint...'
        : 'Reset lock active (queue uploads blocked). Starting paginated cloud & offline clean reset...'
    );
    try {
      const result = await syncService.performCompleteCloudAndLocalReset({
        restartFresh: mode === 'start_fresh',
        onStepText: (step) => setCleanResetStep(step),
        onProgress: (progress) => setCleanResetProgress(progress),
      });
      await idbStorage.refreshDiagnostics();
      setCleanResetResult(result);
      setCleanResetProgress(syncService.getCleanResetProgressSnapshot());

      if (result.success) {
        setCleanResetModalOpen(false);
        setCleanResetConfirmText('');
        const totalCloudDeleted =
          result.deletedStoreSyncDocs +
          result.deletedPublicInvoices +
          result.deletedLegacySubDocs +
          result.resetSequenceDocs +
          result.deletedShops +
          result.deletedUsers +
          result.deletedCustomRoles +
          result.deletedAdminDocs +
          result.deletedExtraCollectionDocsCount;
        setRestoreMessage(
          `Complete Fresh Start Factory Cleanup finished${result.resumedFromCheckpoint ? ' (resumed from checkpoint)' : ''}: 0 business records remain, 0 shops remain, pending sync queue cleared (0 ops), ${totalCloudDeleted} Firestore doc(s) deleted (${result.deletedShops} shop(s), ${result.deletedUsers} user profile(s), ${result.deletedCustomRoles} role(s), ${result.deletedExtraCollectionDocsCount} extra doc(s)). Only Super Admin gdrasel04@gmail.com, app features, and global plans remain.`
        );
      } else {
        setErrorMessage(
          result.error ||
            `Clean reset paused at stage "${result.failedStage || 'unknown'}". Progress saved to checkpoint — click Resume to continue.`
        );
      }
    } catch (err: any) {
      setErrorMessage(err?.message || 'Failed to complete clean data reset.');
      setCleanResetProgress(syncService.getCleanResetProgressSnapshot());
    } finally {
      setIsRunningCleanReset(false);
      setCleanResetStep('');
    }
  };

  const handleConfirmCleanDataReset = async () => {
    await executeCleanResetFlow(hasPausedCheckpoint ? 'resume' : 'start_fresh');
  };

  const handleDiscardCheckpoint = () => {
    if (isRunningCleanReset) return;
    syncService.discardCleanResetCheckpoint();
    setCleanResetProgress(null);
    setCleanResetResult(null);
    setErrorMessage(null);
  };

  const renderResetTelemetry = (progress: CleanResetProgress) => {
    const pageNum = progress.currentPage || progress.checkpoint?.storeSyncPageNumber || 0;
    const docsInPage = progress.docsFoundInPage ?? progress.checkpoint?.lastPageDocsFound ?? 0;
    const deletedCount =
      progress.deletedCount ?? progress.checkpoint?.deletedStoreSyncShardCount ?? 0;
    const remainingCount =
      progress.remainingCount ??
      (progress.checkpoint?.knownShardIds?.length
        ? progress.checkpoint.knownShardIds.length
        : progress.checkpoint?.storeSyncSweepDone
        ? 0
        : null);
    const cursorId = progress.checkpoint?.lastStoreSyncCursorId || null;
    const activeErrorText = progress.errorDetail || errorMessage || '';
    const lowerErrText = activeErrorText.toLowerCase();
    const isQuotaPause =
      !isRunningCleanReset &&
      Boolean(activeErrorText) &&
      (progress.errorCode === 'resource-exhausted' ||
        lowerErrText.includes('resource-exhausted') ||
        lowerErrText.includes('quota'));
    const isDailyFreeTierQuota =
      isQuotaPause &&
      (lowerErrText.includes('free daily') ||
        lowerErrText.includes('free tier database') ||
        lowerErrText.includes('cannot exceed free quota') ||
        lowerErrText.includes('per day'));

    return (
      <div className="space-y-2">
        {activeErrorText && !isRunningCleanReset && (
          <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-300 text-[11px] text-rose-900 space-y-1.5 break-words">
            <div className="font-bold flex items-center gap-1.5">
              <XCircle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
              <span>
                {progress.errorCode
                  ? `Error (${progress.errorCode}) at stage "${progress.checkpoint?.failedStage || progress.currentStage}"`
                  : `Stage "${progress.checkpoint?.failedStage || progress.currentStage}" paused`}
              </span>
            </div>
            <div className="font-mono text-[10px] leading-relaxed">
              {activeErrorText}
            </div>
            {isQuotaPause && (
              <div className="p-2 rounded-md bg-amber-50 border border-amber-300 text-amber-950 text-[10px] space-y-1">
                <div className="font-bold">
                  {isDailyFreeTierQuota
                    ? 'Daily Free-Tier Database Write Quota Reached'
                    : 'Firestore Write/Read Rate Limit Reached'}
                </div>
                <p className="leading-relaxed">
                  {isDailyFreeTierQuota ? (
                    <>
                      Firestore database <code className="bg-amber-100 px-1 rounded">ai-studio-quicklinephonepo-a7240f14-d0ab-47d0-87a5-2dd67366de60</code> (project <code className="bg-amber-100 px-1 rounded">spherical-minutia-pcbh2</code>) is a free-tier database whose daily write cap resets at midnight Pacific Time — Google enforces this cap even if project billing is enabled.
                    </>
                  ) : (
                    <>
                      Firestore temporarily rate-limited delete batches. Your checkpoint is saved without advancing cursors or deleting local IndexedDB / queued ops prematurely.
                    </>
                  )}
                </p>
                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  <span>
                    Safe next step: Wait for quota reset and click <strong>Resume from Last Checkpoint</strong>
                    {isDailyFreeTierQuota ? ', or upgrade the database in Firebase Console:' : '.'}
                  </span>
                  {isDailyFreeTierQuota && (
                    <a
                      href="https://console.firebase.google.com/project/spherical-minutia-pcbh2/firestore/databases/ai-studio-quicklinephonepo-a7240f14-d0ab-47d0-87a5-2dd67366de60/data?openUpgradeDialog=true"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center px-2 py-1 rounded bg-amber-700 hover:bg-amber-800 text-white font-bold no-underline"
                    >
                      Open Firebase Database Upgrade
                    </a>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 text-[10px]">
          <div className="p-2 rounded-lg bg-white border border-slate-200">
            <div className="text-slate-500">Current Page</div>
            <div className="font-mono font-bold text-slate-900">
              {pageNum > 0 ? `#${pageNum}` : '—'}
            </div>
          </div>
          <div className="p-2 rounded-lg bg-white border border-slate-200">
            <div className="text-slate-500">Docs Found (Page)</div>
            <div className="font-mono font-bold text-slate-900">{docsInPage}</div>
          </div>
          <div className="p-2 rounded-lg bg-white border border-slate-200">
            <div className="text-slate-500">Deleted (Shards)</div>
            <div className="font-mono font-bold text-emerald-700">{deletedCount}</div>
          </div>
          <div className="p-2 rounded-lg bg-white border border-slate-200">
            <div className="text-slate-500">Known Remaining</div>
            <div className="font-mono font-bold text-slate-900">
              {remainingCount !== null ? remainingCount : 'Sweeping'}
            </div>
          </div>
        </div>
        <div className="text-[10px] font-mono text-slate-600 bg-white border border-slate-200 rounded-md px-2 py-1 break-all">
          Saved Checkpoint Cursor: {cursorId || 'Start of collection (no shard cursor committed yet)'}
        </div>
      </div>
    );
  };

  const renderResetStageChecklist = (stages: CleanResetStageInfo[]) => (
    <div className="space-y-1.5 max-h-60 overflow-y-auto pr-1">
      {stages.map((st) => {
        const badgeStyle =
          st.status === 'completed'
            ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
            : st.status === 'running'
            ? 'bg-blue-100 text-blue-800 border-blue-200'
            : st.status === 'failed'
            ? 'bg-rose-100 text-rose-800 border-rose-200'
            : st.status === 'skipped'
            ? 'bg-amber-100 text-amber-800 border-amber-200'
            : 'bg-slate-100 text-slate-600 border-slate-200';
        const countText =
          st.totalUnits !== null
            ? `${st.completedUnits}/${st.totalUnits}`
            : st.completedUnits > 0
            ? `${st.completedUnits} deleted`
            : '—';

        return (
          <div
            key={st.id}
            className="flex items-start justify-between gap-2 p-2 rounded-lg bg-white border border-slate-200 text-[11px]"
          >
            <div className="flex items-start gap-2 min-w-0">
              {st.status === 'completed' && (
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
              )}
              {st.status === 'running' && (
                <RefreshCw className="w-3.5 h-3.5 text-blue-600 animate-spin shrink-0 mt-0.5" />
              )}
              {st.status === 'failed' && (
                <XCircle className="w-3.5 h-3.5 text-rose-600 shrink-0 mt-0.5" />
              )}
              {(st.status === 'pending' || st.status === 'skipped') && (
                <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
              )}
              <div className="min-w-0">
                <div className="font-semibold text-slate-800 break-words">{st.label}</div>
                {st.error ? (
                  <div className="text-[10px] text-rose-700 font-medium break-words">{st.error}</div>
                ) : st.detail ? (
                  <div className="text-[10px] text-slate-500 break-words">{st.detail}</div>
                ) : null}
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <span className="font-mono text-[10px] text-slate-600">{countText}</span>
              <span className={`px-1.5 py-0.5 rounded border text-[9px] font-bold uppercase ${badgeStyle}`}>
                {st.status}
              </span>
            </div>
          </div>
        );
      })}
    </div>
  );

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
                <ShieldCheck className={`w-4 h-4 ${pwaStatus.offlineCacheReady ? 'text-emerald-600' : 'text-amber-600'}`} />
                <span>
                  Offline App Shell &amp; Service Worker:{' '}
                  <span className={pwaStatus.offlineCacheReady ? 'text-emerald-700' : 'text-amber-700'}>
                    {!pwaStatus.supported
                      ? 'Unsupported Browser Context'
                      : pwaStatus.offlineCacheReady
                      ? `Verified Ready (${pwaStatus.cachedAssetCount} cached assets)`
                      : `Incomplete: ${pwaStatus.registrationState} (${pwaStatus.cachedAssetCount} cached assets)`}
                  </span>
                </span>
              </div>
              <div className="text-[11px] text-slate-500">
                SW Controller: {pwaStatus.controllerActive ? 'Controlling page' : 'Not yet active (reload once if freshly installed)'}
                {pwaStatus.lastCheckedAt ? ` • Verified: ${new Date(pwaStatus.lastCheckedAt).toLocaleTimeString()}` : ''}
                {pwaStatus.error ? ` • Notice: ${pwaStatus.error}` : ''}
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

          {pwaStatus.supported && (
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

          {pwaStatus.missingAssets.length > 0 && (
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

        {/* Sync Circuit Breaker & Queue Protection Diagnostics */}
        <div
          className={`p-3.5 rounded-xl border text-xs space-y-2 ${
            sync.circuitBreakerOpen || resetLockActive || sync.legacyQueueProtected
              ? 'bg-amber-50/90 border-amber-300 text-amber-950'
              : 'bg-emerald-50/60 border-emerald-200 text-emerald-950'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="font-bold flex items-center gap-1.5">
              {sync.circuitBreakerOpen || resetLockActive ? (
                <Lock className="w-4 h-4 text-amber-700 shrink-0" />
              ) : (
                <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
              )}
              <span>
                Sync Circuit Breaker:{' '}
                {sync.circuitBreakerOpen
                  ? `OPEN (${sync.circuitBreakerReason || 'halted'})`
                  : resetLockActive
                  ? 'LOCKED BY RESET CHECKPOINT'
                  : 'CLOSED (Quota Guard Armed)'}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-[10px] font-mono">
              <span className="px-2 py-0.5 rounded bg-white/80 border border-slate-200 font-bold">
                Tab Role: {sync.isLeaderTab ? 'Leader Tab' : 'Standby Tab'}
              </span>
              {(sync.legacyQueueProtected || sync.pendingQueueCount > 0) && (
                <span className="px-2 py-0.5 rounded bg-white/80 border border-amber-300 font-bold text-amber-900">
                  {sync.legacyQueueProtected
                    ? `${sync.pendingQueueCount} Ops Preserved (Auto-Upload Blocked)`
                    : `${sync.pendingQueueCount} Queued`}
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
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] text-amber-900">
                  All background periodic timers, auto-retries, and real-time write cascades are halted.
                </span>
                <button
                  type="button"
                  disabled={resetLockActive}
                  onClick={handleResetCircuitBreaker}
                  className="px-3 py-1.5 rounded-lg bg-amber-700 hover:bg-amber-800 disabled:bg-slate-300 disabled:text-slate-600 text-white text-[11px] font-bold cursor-pointer disabled:cursor-not-allowed shrink-0"
                  title={
                    resetLockActive
                      ? 'Complete or discard the Clean Reset checkpoint first before resetting the Circuit Breaker.'
                      : 'Manually clear Sync Circuit Breaker after Firestore quota recovers'
                  }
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
          ) : resetLockActive ? (
            <span className="text-xs text-amber-800 font-semibold flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
              <span>Factory Reset Lock Active • Background sync &amp; {sync.pendingQueueCount} queued upload(s) blocked until reset completes or checkpoint is discarded.</span>
            </span>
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

          <button
            type="button"
            disabled={resetLockActive || sync.circuitBreakerOpen}
            onClick={handleTestCloudSync}
            className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:bg-slate-300 disabled:text-slate-600 text-white text-xs font-bold transition-all cursor-pointer disabled:cursor-not-allowed shrink-0"
          >
            {resetLockActive
              ? 'Sync Paused (Reset Lock Active)'
              : sync.circuitBreakerOpen
              ? 'Sync Paused (Circuit Breaker Open)'
              : 'Check Sync Health / Sync Now'}
          </button>
        </div>
      </div>

      {/* Super Admin Complete Clean Data Reset (Zero Demo / Test Records) */}
      {isSuperAdmin && (
        <div className="bg-rose-50/70 p-5 rounded-2xl border border-rose-200 shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-rose-200/70">
            <div className="flex items-center gap-2">
              <Trash2 className="w-4 h-4 text-rose-600" />
              <h3 className="font-bold text-sm text-rose-950">
                Complete Fresh Start Factory Cleanup (Zero Shop &amp; Business Data)
              </h3>
            </div>
            <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-rose-100 text-rose-800 border border-rose-300 uppercase">
              Super Admin Only
            </span>
          </div>

          <p className="text-xs text-rose-900 leading-relaxed">
            Permanently deletes ALL shops, shop branding/CR/VAT/logos/settings/licenses, non-Super-Admin users, custom roles, and all business/demo/test records across Firebase Firestore (<code className="bg-rose-100 px-1 rounded">store_sync</code>, <code className="bg-rose-100 px-1 rounded">public_invoices</code>, <code className="bg-rose-100 px-1 rounded">store_sequences</code>, <code className="bg-rose-100 px-1 rounded">shops</code>, <code className="bg-rose-100 px-1 rounded">custom_roles</code>, non-Super-Admin <code className="bg-rose-100 px-1 rounded">users</code>), IndexedDB, localStorage, sessionStorage, audit logs, and all <strong>{sync.pendingQueueCount}</strong> pending sync operation(s). Preserves <strong>ONLY</strong> Super Admin (<code className="bg-rose-100 px-1 rounded">gdrasel04@gmail.com</code>), app modules &amp; Feature Registry, global subscription plans, license logic, and Firebase config.
          </p>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-[11px]">
            <div className="p-2.5 rounded-xl bg-white border border-rose-200">
              <div className="text-slate-500">Total Business Records</div>
              <div className="font-mono font-bold text-sm text-slate-900">
                {verificationCounts.totalBusinessRecords}
              </div>
            </div>
            <div className="p-2.5 rounded-xl bg-white border border-rose-200">
              <div className="text-slate-500">Pending Sync Queue</div>
              <div className="font-mono font-bold text-sm text-slate-900">
                {sync.pendingQueueCount}
              </div>
            </div>
            <div className="p-2.5 rounded-xl bg-white border border-rose-200">
              <div className="text-slate-500">Deleted Markers / Tombstones</div>
              <div className="font-mono font-bold text-sm text-slate-900">
                {verificationCounts.deletedMarkers}
              </div>
            </div>
            <div className="p-2.5 rounded-xl bg-white border border-rose-200">
              <div className="text-slate-500">Users / Shop Contexts</div>
              <div className="font-mono font-bold text-sm text-emerald-700">
                {verificationCounts.preservedUsers} / {verificationCounts.preservedShops}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl bg-white border border-rose-200 text-[11px]">
            <div className="flex flex-wrap items-center gap-3">
              <span className="inline-flex items-center gap-1.5 font-semibold">
                <Lock className={`w-3.5 h-3.5 ${resetLockActive ? 'text-amber-600' : 'text-slate-400'}`} />
                <span className={resetLockActive ? 'text-amber-800' : 'text-slate-600'}>
                  Reset Lock:{' '}
                  <strong>
                    {resetLockActive
                      ? 'ACTIVE (Background Sync, Queue Uploads & Listeners Blocked)'
                      : 'Ready'}
                  </strong>
                </span>
              </span>
              <span className="inline-flex items-center gap-1.5 font-semibold">
                <Shield
                  className={`w-3.5 h-3.5 ${
                    isFirebaseSuperAdminSignedIn ? 'text-emerald-600' : 'text-rose-600'
                  }`}
                />
                <span className={isFirebaseSuperAdminSignedIn ? 'text-emerald-800' : 'text-rose-800'}>
                  Firebase Auth:{' '}
                  <strong>
                    {isFirebaseSuperAdminSignedIn
                      ? `Connected (${firebaseUser?.email})`
                      : isFirebaseSignedIn
                      ? `Signed in as ${firebaseUser?.email} (Must be gdrasel04@gmail.com)`
                      : 'NOT Signed In (Required for Firestore Wipe)'}
                  </strong>
                </span>
              </span>
            </div>
            {!isFirebaseSuperAdminSignedIn && sync.isOnline && (
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="px-3 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-bold cursor-pointer shrink-0"
              >
                Sign In as gdrasel04@gmail.com
              </button>
            )}
          </div>

          {cleanResetProgress && (hasPausedCheckpoint || isRunningCleanReset) && (
            <div className="p-3.5 rounded-xl bg-amber-50/80 border border-amber-200 space-y-2.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-bold text-amber-950 flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 text-amber-600" />
                  <span>
                    {isRunningCleanReset
                      ? 'Clean Data Reset In Progress (Paginated & Checkpointed)'
                      : 'Interrupted Clean Reset Checkpoint Detected — Ready to Resume'}
                  </span>
                </div>
                {existingResetCheckpoint?.failedStage && !isRunningCleanReset && (
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-rose-100 text-rose-800 border border-rose-200">
                    Failed Stage: {existingResetCheckpoint.failedStage}
                  </span>
                )}
              </div>

              <div className="text-[11px] text-amber-900 break-words">
                {cleanResetStep || cleanResetProgress.message}
              </div>

              {!isFirebaseSuperAdminSignedIn && sync.isOnline && !isRunningCleanReset && (
                <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-300 text-[11px] text-rose-900 flex flex-wrap items-center justify-between gap-2">
                  <span>
                    <strong>Firebase Auth session required before resuming:</strong> Sign in with <code className="bg-rose-100 px-1 rounded">gdrasel04@gmail.com</code> so Firestore collections are wiped before local storage clears.
                  </span>
                  <button
                    type="button"
                    onClick={() => setAuthModalOpen(true)}
                    className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-bold cursor-pointer"
                  >
                    Sign In Now
                  </button>
                </div>
              )}

              {renderResetTelemetry(cleanResetProgress)}

              {renderResetStageChecklist(cleanResetProgress.stages)}

              {!isRunningCleanReset && hasPausedCheckpoint && (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => void executeCleanResetFlow('resume')}
                    className="px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold shadow-xs transition-all cursor-pointer flex items-center gap-1.5"
                  >
                    <Play className="w-3.5 h-3.5" />
                    <span>Resume from Last Checkpoint</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleDiscardCheckpoint}
                    className="px-3 py-2 rounded-xl bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 text-xs font-semibold cursor-pointer flex items-center gap-1.5"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Discard Checkpoint</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {cleanResetResult && (
            <div className="p-3.5 rounded-xl bg-white border border-slate-200 space-y-2 text-xs">
              <div className="font-bold text-slate-900 flex items-center gap-1.5">
                <CheckCircle2
                  className={`w-4 h-4 ${
                    cleanResetResult.success ? 'text-emerald-600' : 'text-amber-600'
                  }`}
                />
                <span>Clean Data Reset Verification Report</span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono text-[11px] text-slate-700">
                <div>Products: {cleanResetResult.verificationCounts.products}</div>
                <div>IMEIs: {cleanResetResult.verificationCounts.imeiPhones}</div>
                <div>Customers: {cleanResetResult.verificationCounts.customers}</div>
                <div>Suppliers: {cleanResetResult.verificationCounts.suppliers}</div>
                <div>Sales/Invoices: {cleanResetResult.verificationCounts.sales}</div>
                <div>Purchases: {cleanResetResult.verificationCounts.purchases}</div>
                <div>Expenses/Pay: {cleanResetResult.verificationCounts.expenses + cleanResetResult.verificationCounts.payments}</div>
                <div>Repairs/Warr: {cleanResetResult.verificationCounts.repairs + cleanResetResult.verificationCounts.warrantyReplacements}</div>
                <div>Shops Remaining: {cleanResetResult.preservedShops}</div>
                <div>Shops Deleted: {cleanResetResult.deletedShops}</div>
                <div>Users Deleted: {cleanResetResult.deletedUsers}</div>
                <div>Roles Deleted: {cleanResetResult.deletedCustomRoles}</div>
                <div>Extra Docs Wiped: {cleanResetResult.deletedExtraCollectionDocsCount}</div>
                <div>
                  Firestore Deleted:{' '}
                  {cleanResetResult.deletedStoreSyncDocs +
                    cleanResetResult.deletedPublicInvoices +
                    cleanResetResult.deletedLegacySubDocs +
                    cleanResetResult.resetSequenceDocs +
                    cleanResetResult.deletedShops +
                    cleanResetResult.deletedUsers +
                    cleanResetResult.deletedCustomRoles +
                    cleanResetResult.deletedAdminDocs +
                    cleanResetResult.deletedExtraCollectionDocsCount}
                </div>
              </div>
              {cleanResetResult.inspectedExtraCollections &&
                cleanResetResult.inspectedExtraCollections.length > 0 && (
                  <div className="text-[11px] text-slate-700 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-2 space-y-1">
                    <div className="font-bold text-slate-800">
                      Extra Root Collections Audit ({cleanResetResult.inspectedExtraCollections.length}):
                    </div>
                    <div className="space-y-0.5 text-[10px] font-mono">
                      {cleanResetResult.inspectedExtraCollections.map((c) => (
                        <div key={c.collection}>
                          {c.collection}:{' '}
                          {c.classification === 'global_system_config_preserved'
                            ? 'PRESERVED (Global System Config)'
                            : `DELETED (${c.deletedDocs} doc(s))`}{' '}
                          ({c.sampleDocs} sampled)
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              {cleanResetResult.deletedUserEmails.length > 0 && (
                <div className="text-[11px] text-slate-700 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-2 space-y-1">
                  <div className="font-bold text-slate-800">
                    Removed Shop/Staff Profiles ({cleanResetResult.deletedUserEmails.length}):
                  </div>
                  <div className="font-mono text-[10px] break-all">
                    {cleanResetResult.deletedUserEmails.join(', ')}
                  </div>
                  <div className="text-amber-800">
                    Note: These accounts are blocked from accessing the app immediately. Because the client SDK cannot delete other users&apos; Firebase Auth logins, remove any legacy Auth login entries in Firebase Console &gt; Authentication &gt; Users.
                  </div>
                </div>
              )}
              {cleanResetResult.offlineOrUnauthenticatedSkippedCloud && (
                <div className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
                  Local IndexedDB &amp; browser storage were wiped, but Firestore cloud wipe was skipped because you are offline or not signed into Firebase Auth. Sign in online as Super Admin and run again to wipe cloud collections.
                </div>
              )}
              {cleanResetResult.success && (
                <div className="pt-1 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100">
                  <span className="text-[11px] text-emerald-800 font-medium">
                    Reload once to complete broken Firestore IndexedDB cache recovery and boot into the fresh empty ERP state.
                  </span>
                  <button
                    type="button"
                    onClick={() => window.location.reload()}
                    className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold shadow-xs cursor-pointer flex items-center gap-1.5"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Reload App Now</span>
                  </button>
                </div>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setCleanResetConfirmText('');
                setCleanResetModalOpen(true);
              }}
              className="px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold shadow-xs transition-all cursor-pointer flex items-center gap-2 active:scale-98"
            >
              <Trash2 className="w-4 h-4" />
              <span>
                {hasPausedCheckpoint
                  ? 'Open Clean Reset & Resume'
                  : 'Execute Complete Clean Data Reset'}
              </span>
            </button>
          </div>
        </div>
      )}

      {/* In-App Clean Reset Confirmation Modal */}
      {cleanResetModalOpen && isSuperAdmin && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl p-6 max-w-lg w-full shadow-2xl border border-slate-200 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-100 text-rose-600 flex items-center justify-center border border-rose-200 shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-bold text-base text-slate-900">
                  {hasPausedCheckpoint
                    ? 'Resume Clean Data Reset from Checkpoint'
                    : 'Confirm Complete Clean Data Reset'}
                </h3>
                <p className="text-xs text-rose-600 font-semibold">
                  Paginated &amp; Checkpointed • Zero Demo Data • Safe Resume
                </p>
              </div>
            </div>

            {!hasPausedCheckpoint && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-900 space-y-1.5 leading-relaxed">
                <p className="font-bold">This permanently executes a Complete Fresh Start Factory Cleanup:</p>
                <p>
                  • Deletes ALL Firestore <code className="bg-rose-100 px-1 rounded">store_sync</code>, <code className="bg-rose-100 px-1 rounded">public_invoices</code>, <code className="bg-rose-100 px-1 rounded">store_sequences</code>, <code className="bg-rose-100 px-1 rounded">shops</code> &amp; subcollections, <code className="bg-rose-100 px-1 rounded">custom_roles</code>, and all non-Super-Admin <code className="bg-rose-100 px-1 rounded">users</code><br />
                  • Wipes IndexedDB, localStorage shop/printer/theme/VAT caches, sessionStorage, audit logs &amp; all {sync.pendingQueueCount} pending queue ops<br />
                  • Keeps <strong>ONLY</strong> Super Admin (<code className="bg-rose-100 px-1 rounded">gdrasel04@gmail.com</code>), App Features &amp; Feature Registry, global subscription plans, license logic &amp; Firebase config<br />
                  • Any old staff Firebase Auth credentials must be removed manually in Firebase Console &gt; Authentication
                </p>
              </div>
            )}

            {!hasPausedCheckpoint && (
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Type <span className="font-mono text-rose-600">RESET</span> to confirm:
                </label>
                <input
                  type="text"
                  value={cleanResetConfirmText}
                  onChange={(e) => setCleanResetConfirmText(e.target.value)}
                  placeholder="RESET"
                  disabled={isRunningCleanReset}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-mono focus:outline-none focus:ring-2 focus:ring-rose-500"
                />
              </div>
            )}

            {cleanResetProgress && (isRunningCleanReset || hasPausedCheckpoint) && (
              <div className="space-y-2.5 p-3 rounded-xl bg-slate-50 border border-slate-200">
                <div className="text-xs font-semibold text-blue-700 break-words">
                  {cleanResetStep || cleanResetProgress.message}
                </div>
                {renderResetTelemetry(cleanResetProgress)}
                {renderResetStageChecklist(cleanResetProgress.stages)}
              </div>
            )}

            <div className="flex flex-wrap justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setCleanResetModalOpen(false)}
                className="px-4 py-2 rounded-xl text-slate-600 hover:bg-slate-100 font-semibold text-xs cursor-pointer"
              >
                {isRunningCleanReset ? 'Minimize' : 'Close'}
              </button>
              {hasPausedCheckpoint && !isRunningCleanReset && (
                <button
                  type="button"
                  onClick={handleDiscardCheckpoint}
                  className="px-3.5 py-2 rounded-xl text-slate-700 bg-slate-100 hover:bg-slate-200 font-semibold text-xs cursor-pointer"
                >
                  Discard &amp; Start Fresh
                </button>
              )}
              <button
                type="button"
                onClick={() => void handleConfirmCleanDataReset()}
                disabled={
                  isRunningCleanReset ||
                  (!hasPausedCheckpoint && cleanResetConfirmText.trim().toUpperCase() !== 'RESET')
                }
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:bg-rose-300 text-white font-bold text-xs shadow-xs transition-all cursor-pointer disabled:cursor-not-allowed flex items-center gap-1.5"
              >
                {hasPausedCheckpoint ? <Play className="w-3.5 h-3.5" /> : <Trash2 className="w-3.5 h-3.5" />}
                <span>
                  {isRunningCleanReset
                    ? 'Running Timed Batches...'
                    : hasPausedCheckpoint
                    ? 'Resume Clean Reset'
                    : 'Wipe All Business Data'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      <FirebaseAuthModal
        isOpen={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
      />
    </div>
  );
};
