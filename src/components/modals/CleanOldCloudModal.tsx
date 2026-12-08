import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Download,
  FileText,
  Package,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';
import { storage } from '../../services/storage';
import { syncService } from '../../services/syncService';

interface CleanOldCloudModalProps {
  isOpen: boolean;
  isSuperAdmin: boolean;
  onClose: () => void;
  onDownloadBackup: () => void;
  onCompleted: (summaryMessage: string) => void;
  onError: (errorMessage: string) => void;
}

type ModalStage = 'entry_warning' | 'configure' | 'confirm_1' | 'confirm_2' | 'done';
type CleanupTarget = 'invoices' | 'stock';

function formatYmdMinusYears(yearsAgo: number): string {
  const dt = new Date();
  dt.setFullYear(dt.getFullYear() - yearsAgo);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export const CleanOldCloudModal: React.FC<CleanOldCloudModalProps> = ({
  isOpen,
  isSuperAdmin,
  onClose,
  onDownloadBackup,
  onCompleted,
  onError,
}) => {
  const [stage, setStage] = useState<ModalStage>('entry_warning');
  const [target, setTarget] = useState<CleanupTarget>('invoices');
  const [fromDate, setFromDate] = useState<string>(() => '2020-01-01');
  const [toDate, setToDate] = useState<string>(() => formatYmdMinusYears(2));

  // Separate Invoice options (never modifies stock)
  const [skipUnpaidDue, setSkipUnpaidDue] = useState<boolean>(true);

  // Separate Inventory Stock options (never modifies invoices)
  const [cleanMovements, setCleanMovements] = useState<boolean>(true);
  const [cleanSoldImeis, setCleanSoldImeis] = useState<boolean>(true);
  const [cleanZeroStockProducts, setCleanZeroStockProducts] = useState<boolean>(false);

  // Double-check final lock
  const [finalChecked, setFinalChecked] = useState<boolean>(false);
  const [isExecuting, setIsExecuting] = useState<boolean>(false);
  const [resultMessage, setResultMessage] = useState<string>('');

  const preview = useMemo(
    () =>
      storage.previewHistoricalPurge({
        target,
        fromDate,
        toDate,
        includeDueInvoices: !skipUnpaidDue,
        stockTargets: {
          stockMovements: cleanMovements,
          soldImeiHistory: cleanSoldImeis,
          zeroStockProducts: cleanZeroStockProducts,
        },
      }),
    [target, fromDate, toDate, skipUnpaidDue, cleanMovements, cleanSoldImeis, cleanZeroStockProducts]
  );

  if (!isOpen) return null;

  const canProceedToConfirm =
    preview.validRange &&
    (target === 'invoices'
      ? preview.matchingInvoices > 0 || isSuperAdmin
      : (cleanMovements || cleanSoldImeis || cleanZeroStockProducts) &&
        preview.totalSelectedStockRecords > 0);

  const handleClose = () => {
    if (isExecuting) return;
    setStage('entry_warning');
    setFinalChecked(false);
    setResultMessage('');
    onClose();
  };

  const applyYearPreset = (yearsAgo: number) => {
    setFromDate('2018-01-01');
    setToDate(formatYmdMinusYears(yearsAgo));
  };

  const handleExecuteFinalDelete = async () => {
    if (!finalChecked || isExecuting) return;
    setIsExecuting(true);
    try {
      if (target === 'invoices') {
        const res = await syncService.purgeHistoricalInvoicesAndSync({
          fromDate: preview.fromDate,
          toDate: preview.toDate,
          includeDueInvoices: !skipUnpaidDue,
        });
        if (res.success) {
          setResultMessage(res.message);
          setStage('done');
          onCompleted(res.message);
        } else {
          onError(res.message || res.error || 'Failed to delete invoices.');
          setStage('configure');
        }
      } else {
        const res = await syncService.purgeHistoricalInventoryStockAndSync({
          fromDate: preview.fromDate,
          toDate: preview.toDate,
          targets: {
            stockMovements: cleanMovements,
            soldImeiHistory: cleanSoldImeis,
            zeroStockProducts: cleanZeroStockProducts,
          },
        });
        if (res.success) {
          setResultMessage(res.message);
          setStage('done');
          onCompleted(res.message);
        } else {
          onError(res.message || res.error || 'Failed to clean inventory stock records.');
          setStage('configure');
        }
      }
    } catch (err: any) {
      onError(err?.message || 'Unexpected error during cleanup.');
      setStage('configure');
    } finally {
      setIsExecuting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-xs">
      <div className="w-full max-w-2xl rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden">
        {/* Modal Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 bg-slate-50">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-rose-100 text-rose-700 flex items-center justify-center">
              <ShieldAlert className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-black text-slate-900">
                Clean Old Cloud &amp; Historical Data
              </h3>
              <p className="text-[11px] text-slate-500">
                Protected 2-step confirmed cleanup • Invoice Delete &amp; Inventory Stock are strictly separate
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={isExecuting}
            onClick={handleClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 transition-colors cursor-pointer disabled:opacity-50"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* STAGE 1: ENTRY WARNING GATE */}
        {stage === 'entry_warning' && (
          <div className="p-5 space-y-4">
            <div className="p-4 rounded-xl bg-amber-50 border border-amber-300 space-y-2">
              <div className="flex items-center gap-2 text-amber-900 font-bold text-xs">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                <span>SECURITY WARNING — SENSITIVE PERMANENT CLEANUP ZONE</span>
              </div>
              <p className="text-xs text-amber-900 leading-relaxed">
                Are you sure you want to enter <strong>Clean Old Cloud</strong>? Anything deleted inside this section will be permanently removed from both your <strong>Local Database</strong> and <strong>Firebase Cloud</strong> across synced devices.
              </p>
              <p className="text-xs text-amber-800">
                We strongly recommend downloading a full JSON backup before deleting historical data.
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
              <button
                type="button"
                onClick={onDownloadBackup}
                className="px-3.5 py-2 rounded-xl border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download JSON Backup First</span>
              </button>

              <div className="flex items-center gap-2 ml-auto">
                <button
                  type="button"
                  onClick={handleClose}
                  className="px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => setStage('configure')}
                  className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer"
                >
                  Yes, Enter Clean Old Cloud
                </button>
              </div>
            </div>
          </div>
        )}

        {/* STAGE 2: SELECT SEPARATE TARGET (INVOICE vs STOCK) + DATE RANGE */}
        {stage === 'configure' && (
          <div className="p-5 space-y-4 max-h-[78vh] overflow-y-auto">
            {/* Step 1: Strictly Separate Mode Selection */}
            <div className="space-y-2">
              <label className="block text-xs font-bold text-slate-800">
                1. Choose What to Clean (2 Separate Modes)
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setTarget('invoices')}
                  className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer ${
                    target === 'invoices'
                      ? 'border-rose-500 bg-rose-50/70 ring-2 ring-rose-500/20'
                      : 'border-slate-200 bg-white hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center gap-2 font-bold text-xs text-slate-900">
                    <FileText
                      className={`w-4 h-4 ${
                        target === 'invoices' ? 'text-rose-600' : 'text-slate-500'
                      }`}
                    />
                    <span>Invoice Delete Only</span>
                  </div>
                  <p className="text-[11px] text-slate-600 mt-1 leading-relaxed">
                    Deletes old Sales Invoices &amp; Firebase QR <span className="font-mono">public_invoices</span> in selected dates. <strong>Inventory stock is NOT modified.</strong>
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setTarget('stock')}
                  className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer ${
                    target === 'stock'
                      ? 'border-amber-500 bg-amber-50/70 ring-2 ring-amber-500/20'
                      : 'border-slate-200 bg-white hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center gap-2 font-bold text-xs text-slate-900">
                    <Package
                      className={`w-4 h-4 ${
                        target === 'stock' ? 'text-amber-600' : 'text-slate-500'
                      }`}
                    />
                    <span>Inventory Stock Cleanup Only</span>
                  </div>
                  <p className="text-[11px] text-slate-600 mt-1 leading-relaxed">
                    Cleans old stock movement logs, sold IMEI logs, or 0-stock items in selected dates. <strong>Invoices are NOT modified.</strong>
                  </p>
                </button>
              </div>
            </div>

            {/* Step 2: Date Range Picker */}
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                  <Calendar className="w-3.5 h-3.5 text-slate-600" />
                  <span>2. Select Date Range (From — To)</span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => applyYearPreset(1)}
                    className="px-2 py-1 rounded-md bg-white border border-slate-200 hover:bg-slate-100 text-[10px] font-bold text-slate-700 cursor-pointer"
                  >
                    Older than 1 Yr
                  </button>
                  <button
                    type="button"
                    onClick={() => applyYearPreset(2)}
                    className="px-2 py-1 rounded-md bg-white border border-slate-200 hover:bg-slate-100 text-[10px] font-bold text-slate-700 cursor-pointer"
                  >
                    Older than 2 Yrs
                  </button>
                  <button
                    type="button"
                    onClick={() => applyYearPreset(3)}
                    className="px-2 py-1 rounded-md bg-white border border-slate-200 hover:bg-slate-100 text-[10px] font-bold text-slate-700 cursor-pointer"
                  >
                    Older than 3 Yrs
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    From Date
                  </label>
                  <input
                    type="date"
                    value={fromDate}
                    onChange={(e) => setFromDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-mono text-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    To Date
                  </label>
                  <input
                    type="date"
                    value={toDate}
                    onChange={(e) => setToDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-mono text-slate-800"
                  />
                </div>
              </div>

              {!preview.validRange && (
                <p className="text-[11px] font-semibold text-rose-600">
                  From Date must be on or before To Date.
                </p>
              )}
            </div>

            {/* Step 3: Category-Specific Options + Live Match Preview */}
            {target === 'invoices' ? (
              <div className="space-y-3">
                <label className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 bg-white cursor-pointer">
                  <input
                    type="checkbox"
                    checked={skipUnpaidDue}
                    onChange={(e) => setSkipUnpaidDue(e.target.checked)}
                    className="mt-0.5 rounded border-slate-300"
                  />
                  <span className="text-xs text-slate-700">
                    <strong className="text-slate-900">Protect Unpaid / Due Invoices</strong>
                    <span className="block text-[11px] text-slate-500">
                      Recommended ON: Keeps invoices with remaining customer balance safe.
                    </span>
                  </span>
                </label>

                <div className="p-3.5 rounded-xl bg-rose-50/70 border border-rose-200 space-y-1.5 text-xs">
                  <div className="font-bold text-rose-950">Preview for Selected Dates:</div>
                  <div className="flex flex-wrap gap-4 font-mono text-[11px] text-rose-900">
                    <span>• Matching Sales Invoices: <strong>{preview.matchingInvoices}</strong></span>
                    <span>• Protected Due Skipped: <strong>{preview.skippedDueInvoices}</strong></span>
                    <span>• Inventory Stock Changes: <strong className="text-emerald-700">0 (Untouched)</strong></span>
                  </div>
                  {preview.matchingInvoices === 0 && isSuperAdmin && preview.validRange && (
                    <p className="text-[11px] text-slate-600 pt-1">
                      Note: 0 local invoices match this range. Super Admin can still proceed to scan &amp; clean any legacy Firebase QR <span className="font-mono">public_invoices</span> created in this date range.
                    </p>
                  )}
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="space-y-2">
                  <label className="flex items-center gap-2.5 p-2.5 rounded-xl border border-slate-200 bg-white cursor-pointer text-xs">
                    <input
                      type="checkbox"
                      checked={cleanMovements}
                      onChange={(e) => setCleanMovements(e.target.checked)}
                    />
                    <span>
                      <strong>Stock Movement Audit Logs</strong> ({preview.matchingStockMovements} matching)
                    </span>
                  </label>
                  <label className="flex items-center gap-2.5 p-2.5 rounded-xl border border-slate-200 bg-white cursor-pointer text-xs">
                    <input
                      type="checkbox"
                      checked={cleanSoldImeis}
                      onChange={(e) => setCleanSoldImeis(e.target.checked)}
                    />
                    <span>
                      <strong>Sold / Returned IMEI History</strong> ({preview.matchingSoldImeis} matching • active <span className="font-mono">in_stock</span> preserved)
                    </span>
                  </label>
                  <label className="flex items-center gap-2.5 p-2.5 rounded-xl border border-slate-200 bg-white cursor-pointer text-xs">
                    <input
                      type="checkbox"
                      checked={cleanZeroStockProducts}
                      onChange={(e) => setCleanZeroStockProducts(e.target.checked)}
                    />
                    <span>
                      <strong>Zero-Stock Discontinued Items (qty = 0)</strong> ({preview.matchingZeroStockProducts} matching)
                    </span>
                  </label>
                </div>

                <div className="p-3.5 rounded-xl bg-amber-50/70 border border-amber-200 space-y-1 text-xs">
                  <div className="font-bold text-amber-950">Preview for Selected Dates:</div>
                  <div className="flex flex-wrap gap-4 font-mono text-[11px] text-amber-900">
                    <span>• Selected Stock Records: <strong>{preview.totalSelectedStockRecords}</strong></span>
                    <span>• Sales Invoices Changed: <strong className="text-emerald-700">0 (Untouched)</strong></span>
                  </div>
                </div>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={handleClose}
                className="px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!canProceedToConfirm}
                onClick={() => {
                  setFinalChecked(false);
                  setStage('confirm_1');
                }}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:bg-slate-200 disabled:text-slate-400 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:cursor-not-allowed"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Review Delete Warnings...</span>
              </button>
            </div>
          </div>
        )}

        {/* STAGE 3: WARNING 1 OF 2 */}
        {stage === 'confirm_1' && (
          <div className="p-5 space-y-4">
            <div className="p-4 rounded-xl bg-amber-50 border-2 border-amber-400 space-y-2.5">
              <div className="flex items-center gap-2 text-amber-950 font-black text-xs">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                <span>CONFIRMATION WARNING 1 OF 2 — VERIFY SELECTION</span>
              </div>
              <p className="text-xs text-amber-950 leading-relaxed">
                Are you really sure you want to delete the following records from{' '}
                <strong>{preview.fromDate}</strong> to <strong>{preview.toDate}</strong>?
              </p>
              <div className="p-3 rounded-lg bg-white border border-amber-200 text-xs space-y-1 font-mono text-slate-800">
                <div>
                  • Target Category:{' '}
                  <strong>
                    {target === 'invoices'
                      ? 'INVOICES ONLY (Inventory Stock untouched)'
                      : 'INVENTORY STOCK ONLY (Invoices untouched)'}
                  </strong>
                </div>
                {target === 'invoices' ? (
                  <>
                    <div>• Sales Invoices to Delete: <strong>{preview.matchingInvoices}</strong></div>
                    <div>• Protected Due Skipped: <strong>{preview.skippedDueInvoices}</strong></div>
                    <div>• Cloud Cleanup: <strong>Removes Firebase public_invoices &amp; sync records in range</strong></div>
                  </>
                ) : (
                  <>
                    <div>• Stock Movement Logs: <strong>{cleanMovements ? preview.matchingStockMovements : 0}</strong></div>
                    <div>• Sold IMEI Logs: <strong>{cleanSoldImeis ? preview.matchingSoldImeis : 0}</strong></div>
                    <div>• Zero-Stock Products: <strong>{cleanZeroStockProducts ? preview.matchingZeroStockProducts : 0}</strong></div>
                  </>
                )}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setStage('configure')}
                className="px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
              >
                Back to Edit Dates
              </button>
              <button
                type="button"
                onClick={() => {
                  setFinalChecked(false);
                  setStage('confirm_2');
                }}
                className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold cursor-pointer"
              >
                Continue to Final Warning (1/2)
              </button>
            </div>
          </div>
        )}

        {/* STAGE 4: FINAL WARNING 2 OF 2 */}
        {stage === 'confirm_2' && (
          <div className="p-5 space-y-4">
            <div className="p-4 rounded-xl bg-rose-50 border-2 border-rose-500 space-y-2.5">
              <div className="flex items-center gap-2 text-rose-950 font-black text-xs">
                <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0" />
                <span>FINAL WARNING 2 OF 2 — IRREVERSIBLE PERMANENT DELETE</span>
              </div>
              <p className="text-xs text-rose-950 leading-relaxed">
                This is your <strong>final confirmation</strong>. Deleting{' '}
                <strong>
                  {target === 'invoices'
                    ? `${preview.matchingInvoices} invoice(s) & matching cloud public_invoices`
                    : `${preview.totalSelectedStockRecords} inventory stock record(s)`}
                </strong>{' '}
                between <strong>{preview.fromDate}</strong> and <strong>{preview.toDate}</strong>{' '}
                will permanently remove them from both the App and Firebase Cloud.
              </p>

              <label className="flex items-start gap-2.5 p-3 rounded-lg bg-white border border-rose-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={finalChecked}
                  onChange={(e) => setFinalChecked(e.target.checked)}
                  disabled={isExecuting}
                  className="mt-0.5"
                />
                <span className="text-xs font-semibold text-rose-950">
                  I have verified the date range ({preview.fromDate} to {preview.toDate}) and confirm permanent deletion from both App &amp; Firebase.
                </span>
              </label>
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={isExecuting}
                onClick={() => setStage('confirm_1')}
                className="px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                Back
              </button>
              <button
                type="button"
                disabled={!finalChecked || isExecuting}
                onClick={handleExecuteFinalDelete}
                className="px-4 py-2 rounded-xl bg-rose-700 hover:bg-rose-800 disabled:bg-slate-200 disabled:text-slate-400 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:cursor-not-allowed"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>
                  {isExecuting
                    ? 'Deleting & Syncing Cloud...'
                    : 'Yes, Permanently Delete Now (Final 2/2)'}
                </span>
              </button>
            </div>
          </div>
        )}

        {/* STAGE 5: COMPLETED */}
        {stage === 'done' && (
          <div className="p-5 space-y-4">
            <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-300 flex items-start gap-2.5">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <div className="text-xs font-black text-emerald-950">
                  Cleanup &amp; Cloud Sync Complete
                </div>
                <p className="text-xs text-emerald-900 leading-relaxed">{resultMessage}</p>
              </div>
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleClose}
                className="px-5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
