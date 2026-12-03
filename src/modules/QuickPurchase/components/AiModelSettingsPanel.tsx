import React, { useState } from 'react';
import {
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  AlertCircle,
  ArrowUp,
  ArrowDown,
  RefreshCw,
  Star,
  Power,
  ShieldCheck,
  Loader2,
  RotateCcw,
} from 'lucide-react';
import type { AiExtractionSettings, AiExtractionModelSlot, AiModelAvailabilityStatus } from '../../../types';
import {
  createDefaultAiExtractionSettings,
  getOrderedAiSlotsForDisplay,
  getSlotRoleLabel,
  moveAiModelPriority,
  normalizeAiExtractionSettings,
  setPrimaryAiModel,
  toggleAiModelEnabled,
} from '../../../utils/aiExtractionModels';

interface AiModelSettingsPanelProps {
  settings: AiExtractionSettings;
  canEdit: boolean;
  onChange: (nextSettings: AiExtractionSettings) => void;
  compact?: boolean;
}

function formatTimestamp(iso?: string | null): string {
  if (!iso) return '—';
  const dt = new Date(iso);
  if (isNaN(dt.getTime())) return '—';
  return dt.toLocaleString([], {
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getAvailabilityBadge(status: AiModelAvailabilityStatus, enabled: boolean) {
  if (!enabled || status === 'disabled') {
    return {
      label: 'Disabled',
      className: 'bg-slate-100 text-slate-600 border-slate-200',
    };
  }
  switch (status) {
    case 'available':
      return {
        label: 'Available',
        className: 'bg-emerald-50 text-emerald-800 border-emerald-200',
      };
    case 'quota_exhausted':
      return {
        label: 'Quota Exceeded (429)',
        className: 'bg-amber-50 text-amber-800 border-amber-300',
      };
    case 'rate_limited':
      return {
        label: 'High Demand / Busy',
        className: 'bg-amber-50 text-amber-800 border-amber-300',
      };
    case 'unavailable':
      return {
        label: 'Unavailable / Unsupported',
        className: 'bg-rose-50 text-rose-800 border-rose-200',
      };
    default:
      return {
        label: 'Ready (Unchecked)',
        className: 'bg-blue-50 text-blue-700 border-blue-200',
      };
  }
}

export const AiModelSettingsPanel: React.FC<AiModelSettingsPanelProps> = ({
  settings,
  canEdit,
  onChange,
  compact = false,
}) => {
  const [isCheckingLive, setIsCheckingLive] = useState(false);
  const [checkNotice, setCheckNotice] = useState<{
    type: 'success' | 'warning' | 'error';
    text: string;
  } | null>(null);

  const normalized = normalizeAiExtractionSettings(settings);
  const orderedSlots = getOrderedAiSlotsForDisplay(normalized);
  const activePrimary = orderedSlots.find((s) => s.isPrimary && s.enabled) || orderedSlots.find((s) => s.enabled);

  const handleToggleSlot = (slot: AiExtractionModelSlot) => {
    if (!canEdit) return;
    onChange(toggleAiModelEnabled(normalized, slot.slotId, !slot.enabled));
  };

  const handleSetPrimary = (slot: AiExtractionModelSlot) => {
    if (!canEdit) return;
    onChange(setPrimaryAiModel(normalized, slot.slotId));
  };

  const handleMove = (slot: AiExtractionModelSlot, dir: 'up' | 'down') => {
    if (!canEdit) return;
    onChange(moveAiModelPriority(normalized, slot.slotId, dir));
  };

  const handleResetDefaults = () => {
    if (!canEdit) return;
    onChange(createDefaultAiExtractionSettings());
    setCheckNotice({
      type: 'success',
      text: 'Restored default 4-model order: Gemini 3.1 Flash Lite (Primary), Gemini Flash Latest, Gemini 3.8 Flash, Gemini 4 Hydrogen.',
    });
  };

  const handleLiveCheck = async () => {
    setIsCheckingLive(true);
    setCheckNotice(null);
    try {
      const apiBase = String((import.meta as any).env?.VITE_API_BASE_URL || '')
        .trim()
        .replace(/\/+$/, '');
      const resp = await fetch(`${apiBase}/api/quick-purchase/models/check`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ runLiveProbe: true }),
      });
      const contentType = String(resp.headers.get('content-type') || '').toLowerCase();
      const data = contentType.includes('application/json')
        ? await resp.json().catch(() => ({}))
        : {};
      if (!resp.ok || !data?.ok) {
        const hostHint =
          resp.status === 405 || resp.status === 404 || !contentType.includes('application/json')
            ? `AI backend endpoint (/api/quick-purchase/models/check) returned HTTP ${resp.status} on this host.`
            : null;
        setCheckNotice({
          type: 'error',
          text:
            data?.error ||
            hostHint ||
            'Could not reach server to check Gemini model availability.',
        });
        return;
      }
      if (!data.apiKeyConfigured) {
        setCheckNotice({
          type: 'error',
          text: 'Server GEMINI_API_KEY is not configured or rejected authentication.',
        });
      }

      const byModel = new Map<string, any>();
      for (const r of data.results || []) {
        byModel.set(r.modelId, r);
      }

      const nextSlots = normalized.slots.map((slot) => {
        const probe = byModel.get(slot.modelId);
        if (!probe) return slot;
        const isUnsupported = probe.availabilityStatus === 'unavailable' && probe.errorStatus === 404;
        return {
          ...slot,
          enabled: isUnsupported ? false : slot.enabled,
          availabilityStatus: probe.availabilityStatus,
          lastCheckedAt: probe.checkedAt || new Date().toISOString(),
          lastErrorAt: probe.errorMessage ? probe.checkedAt : slot.lastErrorAt,
          lastErrorCode: probe.errorCode || null,
          lastErrorStatus: probe.errorStatus ?? null,
          lastErrorMessage: probe.errorMessage || null,
        };
      });

      const updated = normalizeAiExtractionSettings({
        ...normalized,
        slots: nextSlots,
        updatedAt: new Date().toISOString(),
      });
      if (canEdit) {
        onChange(updated);
      }

      const availableCount = (data.results || []).filter(
        (r: any) => r.availabilityStatus === 'available'
      ).length;
      setCheckNotice({
        type: availableCount > 0 ? 'success' : 'warning',
        text:
          availableCount > 0
            ? `Live API check finished: ${availableCount} of 4 models responded healthy right now.`
            : 'Live API check finished: all 4 models reported temporary demand, quota, or availability limits.',
      });
    } catch (err: any) {
      setCheckNotice({
        type: 'error',
        text: err?.message || 'Network error while testing Gemini models.',
      });
    } finally {
      setIsCheckingLive(false);
    }
  };

  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
      {/* Header */}
      <div className="p-4 sm:p-5 bg-gradient-to-r from-indigo-50/90 via-white to-slate-50 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0 shadow-xs">
            <Sparkles className="w-5 h-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-extrabold text-slate-900">
                Quick Purchase AI Bill Extraction — 4-Model Backup &amp; Failover
              </h3>
              {activePrimary && (
                <span className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-indigo-100 text-indigo-800 border border-indigo-200">
                  Active Primary: {activePrimary.displayName}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-600 mt-0.5">
              Tries only 1 model at a time in sequential priority order and stops as soon as structured bill JSON is extracted.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleLiveCheck}
            disabled={isCheckingLive}
            className="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            {isCheckingLive ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5" />
            )}
            <span>{isCheckingLive ? 'Checking Live API...' : 'Check Live Availability'}</span>
          </button>
          {canEdit && (
            <button
              type="button"
              onClick={handleResetDefaults}
              className="px-3 py-1.5 rounded-xl bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Order</span>
            </button>
          )}
        </div>
      </div>

      {/* Auto-fallback & Permission strip */}
      <div className="px-4 sm:px-5 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs">
        <label className="flex items-center gap-2 font-semibold text-slate-800 cursor-pointer">
          <input
            type="checkbox"
            checked={normalized.autoFallbackEnabled}
            disabled={!canEdit}
            onChange={(e) =>
              canEdit &&
              onChange({
                ...normalized,
                autoFallbackEnabled: e.target.checked,
                updatedAt: new Date().toISOString(),
              })
            }
            className="rounded border-slate-300 text-indigo-600"
          />
          <span>
            Automatic Sequential Failover (automatically try Backup #1 → Backup #2 → Backup #3 when primary hits 429/503/504/404)
          </span>
        </label>

        {!canEdit && (
          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-800 bg-amber-50 border border-amber-200 px-2.5 py-0.5 rounded-md">
            <ShieldCheck className="w-3.5 h-3.5" />
            Read-only view (Admin permission required to edit model order)
          </span>
        )}
      </div>

      {checkNotice && (
        <div
          className={`mx-4 sm:mx-5 mt-3 p-2.5 rounded-xl border text-xs font-semibold flex items-center gap-2 ${
            checkNotice.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : checkNotice.type === 'warning'
              ? 'bg-amber-50 border-amber-300 text-amber-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          {checkNotice.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          ) : checkNotice.type === 'warning' ? (
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
          )}
          <span>{checkNotice.text}</span>
        </div>
      )}

      {/* 4 Model Slots Table / Cards */}
      <div className={`p-4 sm:p-5 space-y-2.5 ${compact ? 'text-xs' : ''}`}>
        {orderedSlots.map((slot, index) => {
          const badge = getAvailabilityBadge(slot.availabilityStatus, slot.enabled);
          const roleLabel = getSlotRoleLabel(slot);

          return (
            <div
              key={slot.slotId}
              className={`rounded-xl border p-3.5 transition-colors flex flex-col xl:flex-row xl:items-center justify-between gap-3 ${
                !slot.enabled
                  ? 'bg-slate-50 border-slate-200 opacity-75'
                  : slot.isPrimary
                  ? 'bg-indigo-50/40 border-indigo-300'
                  : 'bg-white border-slate-200'
              }`}
            >
              <div className="space-y-1 min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`px-2 py-0.5 rounded-md text-[11px] font-extrabold uppercase tracking-wide ${
                      slot.isPrimary
                        ? 'bg-indigo-600 text-white'
                        : 'bg-slate-200 text-slate-800'
                    }`}
                  >
                    {roleLabel}
                  </span>
                  <span className="font-bold text-sm text-slate-900">{slot.displayName}</span>
                  <code className="px-2 py-0.5 rounded bg-slate-100 border border-slate-200 font-mono text-[11px] text-slate-700">
                    {slot.modelId}
                  </code>
                  <span
                    className={`px-2 py-0.5 rounded-md text-[11px] font-bold border ${badge.className}`}
                  >
                    {badge.label}
                  </span>
                </div>

                <p className="text-[11px] text-slate-600">{slot.roleDescription}</p>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500 pt-0.5">
                  <span>
                    Last Success:{' '}
                    <strong className="text-slate-700">{formatTimestamp(slot.lastSuccessfulAt)}</strong>
                  </span>
                  {slot.lastCheckedAt && (
                    <span>
                      Last Checked:{' '}
                      <strong className="text-slate-700">{formatTimestamp(slot.lastCheckedAt)}</strong>
                    </span>
                  )}
                  {slot.lastErrorMessage && (
                    <span className="text-rose-700 font-medium truncate max-w-xl" title={slot.lastErrorMessage}>
                      Last Error{slot.lastErrorStatus ? ` (${slot.lastErrorStatus})` : ''}:{' '}
                      {slot.lastErrorMessage}
                    </span>
                  )}
                </div>
              </div>

              {canEdit && (
                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleToggleSlot(slot)}
                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border flex items-center gap-1 cursor-pointer ${
                      slot.enabled
                        ? 'bg-emerald-50 hover:bg-emerald-100 border-emerald-300 text-emerald-800'
                        : 'bg-white hover:bg-slate-100 border-slate-300 text-slate-700'
                    }`}
                  >
                    <Power className="w-3.5 h-3.5" />
                    <span>{slot.enabled ? 'Enabled' : 'Disabled'}</span>
                  </button>

                  {!slot.isPrimary && (
                    <button
                      type="button"
                      onClick={() => handleSetPrimary(slot)}
                      className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 flex items-center gap-1 cursor-pointer"
                    >
                      <Star className="w-3.5 h-3.5" />
                      <span>Make Primary</span>
                    </button>
                  )}

                  <div className="flex items-center border border-slate-200 rounded-lg overflow-hidden bg-white">
                    <button
                      type="button"
                      disabled={index === 0}
                      onClick={() => handleMove(slot, 'up')}
                      title="Move higher in priority"
                      className="p-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-30 cursor-pointer"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={index === orderedSlots.length - 1}
                      onClick={() => handleMove(slot, 'down')}
                      title="Move lower in priority"
                      className="p-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-30 border-l border-slate-200 cursor-pointer"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })}

        <div className="text-[11px] text-slate-500 pt-1">
          API keys stay strictly protected on the backend server via <code className="font-mono">GEMINI_API_KEY</code> and are never sent to the browser.
        </div>
      </div>
    </div>
  );
};
