import React, { useState } from 'react';
import {
  Database,
  Download,
  Upload,
  RefreshCw,
  Server,
  CheckCircle2,
  AlertTriangle,
  FileJson,
  Cloud,
  HardDrive,
} from 'lucide-react';
import { useStorage } from '../../hooks/useStorage';
import { syncService } from '../../services/syncService';

export const BackupView: React.FC = () => {
  const { state, storage } = useStorage();

  const [restoreMessage, setRestoreMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [cloudEndpoint, setCloudEndpoint] = useState(
    state.cloudConfig?.apiEndpoint || 'https://api.quicklinephone-bahrain.com/v1/sync'
  );
  const [syncStatus, setSyncStatus] = useState<string | null>(null);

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
          setRestoreMessage('System state successfully restored from backup file!');
        } else {
          setErrorMessage('Invalid JSON format or missing core tables.');
        }
      } catch (err) {
        setErrorMessage('Failed to read or parse backup file.');
      }
    };
    reader.readAsText(file);
  };

  const handleTestCloudSync = async () => {
    if (!navigator.onLine) {
      setSyncStatus('Offline mode: Internet unavailable. Local storage is fully active and changes will sync automatically when back online.');
      return;
    }
    setSyncStatus('Connecting to Firebase Firestore (quick-line-phone-main)...');
    try {
      const res = await syncService.syncWithFirebase();
      if (res.success) {
        setSyncStatus('Firebase Cloud Sync Active: Local storage is synchronized with Firestore database without duplicates.');
      } else {
        setSyncStatus(`Sync Status: Local storage preserved. ${res.error || 'Cloud synchronization queued for retry.'}`);
      }
    } catch (e: any) {
      setSyncStatus(`Sync Status: Local storage preserved. ${e?.message || 'Queued for automatic sync.'}`);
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
            Safeguard your Sitra shop records, export local JSON archives, and configure remote synchronization
          </p>
        </div>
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
            Download a full snapshot of all products, IMEI serial logs, accessories, invoices, repair tickets, customer CPR records, supplier dues, and expenses as a single encrypted JSON file.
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
            onClick={handleDownloadBackup}
            className="w-full py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-xs transition-all active:scale-98"
          >
            <FileJson className="w-4 h-4" />
            <span>Download Full Backup File (.json)</span>
          </button>
        </div>

        {/* Restore Card */}
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-4">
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
              <div className="text-[11px] text-slate-400 mt-1">Supports QuickLinePhone format</div>
            </label>
          </div>

          <div className="text-[11px] text-slate-400 text-center">
            * Restoring replaces the current in-memory &amp; localStorage tables immediately.
          </div>
        </div>
      </div>

      {/* Cloud Connectivity Architecture */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-4">
        <div className="flex items-center gap-2 pb-2 border-b border-slate-100">
          <Cloud className="w-4 h-4 text-emerald-600" />
          <h3 className="font-bold text-sm text-slate-900">Cloud Database Integration Architecture</h3>
        </div>

        <p className="text-xs text-slate-600 leading-relaxed">
          The system architecture includes an abstract <code className="bg-slate-100 px-1 py-0.5 rounded font-mono font-bold">CloudDatabaseDriver</code> interface with automated offline-first fallback. When configured with credentials, it automatically synchronizes multi-branch inventory between Windows PC, iPhone, and Android devices.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Active Storage Driver
            </label>
            <div className="flex items-center gap-2 p-2 rounded-xl bg-slate-100 border border-slate-200 font-mono text-xs font-bold text-slate-800">
              <HardDrive className="w-4 h-4 text-blue-600" />
              <span>Local Storage (IndexedDB / HTML5 Web Storage)</span>
            </div>
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Cloud Sync REST / Firestore Endpoint
            </label>
            <input
              type="text"
              value={cloudEndpoint}
              onChange={(e) => setCloudEndpoint(e.target.value)}
              placeholder="https://api.quicklinephone-bahrain.com/v1/sync"
              className="w-full px-3 py-2 border border-slate-300 rounded-xl font-mono text-xs"
            />
          </div>
        </div>

        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-2">
          {syncStatus ? (
            <span className="text-xs text-blue-700 font-semibold">{syncStatus}</span>
          ) : (
            <span className="text-xs text-slate-400">Offline-ready • Continuous auto-save enabled</span>
          )}

          <button
            type="button"
            onClick={handleTestCloudSync}
            className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold transition-all"
          >
            Check Sync Health
          </button>
        </div>
      </div>
    </div>
  );
};
