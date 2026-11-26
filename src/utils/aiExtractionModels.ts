import type {
  AiExtractionModelId,
  AiExtractionModelSlot,
  AiExtractionSettings,
  AiModelAvailabilityStatus,
} from '../types';

export interface AiExtractionAttemptRecord {
  modelId: AiExtractionModelId | string;
  displayName: string;
  slotId?: string;
  status: 'success' | 'failed' | 'skipped';
  durationMs: number;
  errorCode?: string | null;
  errorCategory?:
    | 'quota_exceeded'
    | 'rate_limited'
    | 'unsupported_model'
    | 'invalid_api_key'
    | 'bad_request'
    | 'timeout'
    | 'empty_or_unreadable'
    | 'unknown'
    | null;
  errorStatus?: number | null;
  errorMessage?: string | null;
}

export const ALLOWED_AI_MODEL_IDS: ReadonlySet<AiExtractionModelId> = new Set([
  'gemini-3.1-flash-lite',
  'gemini-flash-latest',
  'gemini-3.8-flash',
  'gemini-4-hydrogen',
]);

export function createDefaultAiExtractionSettings(): AiExtractionSettings {
  const slots: AiExtractionModelSlot[] = [
    {
      slotId: 'model_1',
      slotLabel: 'Model 1',
      displayName: 'Gemini 3.1 Flash Lite',
      modelId: 'gemini-3.1-flash-lite',
      roleDescription: 'Fast multimodal OCR model for supplier bills & receipts',
      enabled: true,
      isPrimary: true,
      priority: 1,
      availabilityStatus: 'unknown',
      lastCheckedAt: null,
      lastSuccessfulAt: null,
      lastErrorAt: null,
      lastErrorCode: null,
      lastErrorStatus: null,
      lastErrorMessage: null,
    },
    {
      slotId: 'model_2',
      slotLabel: 'Model 2',
      displayName: 'Gemini Flash Latest',
      modelId: 'gemini-flash-latest',
      roleDescription: 'Latest official Gemini Flash alias model',
      enabled: true,
      isPrimary: false,
      priority: 2,
      availabilityStatus: 'unknown',
      lastCheckedAt: null,
      lastSuccessfulAt: null,
      lastErrorAt: null,
      lastErrorCode: null,
      lastErrorStatus: null,
      lastErrorMessage: null,
    },
    {
      slotId: 'model_3',
      slotLabel: 'Model 3',
      displayName: 'Gemini 3.8 Flash',
      modelId: 'gemini-3.8-flash',
      roleDescription: 'Gemini 3.8 Flash multimodal backup model',
      enabled: true,
      isPrimary: false,
      priority: 3,
      availabilityStatus: 'unknown',
      lastCheckedAt: null,
      lastSuccessfulAt: null,
      lastErrorAt: null,
      lastErrorCode: null,
      lastErrorStatus: null,
      lastErrorMessage: null,
    },
    {
      slotId: 'model_4',
      slotLabel: 'Model 4',
      displayName: 'Gemini 4 Hydrogen (App Default)',
      modelId: 'gemini-4-hydrogen',
      roleDescription: 'Previously configured Quick Bill default model (Backup #3)',
      enabled: true,
      isPrimary: false,
      priority: 4,
      availabilityStatus: 'unknown',
      lastCheckedAt: null,
      lastSuccessfulAt: null,
      lastErrorAt: null,
      lastErrorCode: null,
      lastErrorStatus: null,
      lastErrorMessage: null,
    },
  ];

  return {
    slots,
    autoFallbackEnabled: true,
  };
}

export function normalizeAiExtractionSettings(
  raw?: Partial<AiExtractionSettings> | null
): AiExtractionSettings {
  const defaults = createDefaultAiExtractionSettings();
  if (!raw || !Array.isArray(raw.slots)) {
    return defaults;
  }

  const rawBySlot = new Map<string, Partial<AiExtractionModelSlot>>();
  for (const s of raw.slots) {
    if (s && s.slotId) {
      rawBySlot.set(s.slotId, s);
    } else if (s && s.modelId) {
      const byModel = defaults.slots.find((d) => d.modelId === s.modelId);
      if (byModel) rawBySlot.set(byModel.slotId, s);
    }
  }

  const merged: AiExtractionModelSlot[] = defaults.slots.map((def) => {
    const incoming = rawBySlot.get(def.slotId);
    if (!incoming) return { ...def };
    return {
      ...def,
      enabled: typeof incoming.enabled === 'boolean' ? incoming.enabled : def.enabled,
      isPrimary: typeof incoming.isPrimary === 'boolean' ? incoming.isPrimary : def.isPrimary,
      priority:
        typeof incoming.priority === 'number' && !isNaN(incoming.priority)
          ? Math.max(1, Math.min(4, Math.round(incoming.priority)))
          : def.priority,
      availabilityStatus: incoming.availabilityStatus || def.availabilityStatus,
      lastCheckedAt: incoming.lastCheckedAt ?? def.lastCheckedAt ?? null,
      lastSuccessfulAt: incoming.lastSuccessfulAt ?? def.lastSuccessfulAt ?? null,
      lastErrorAt: incoming.lastErrorAt ?? def.lastErrorAt ?? null,
      lastErrorCode: incoming.lastErrorCode ?? def.lastErrorCode ?? null,
      lastErrorStatus:
        typeof incoming.lastErrorStatus === 'number' ? incoming.lastErrorStatus : null,
      lastErrorMessage: incoming.lastErrorMessage ?? def.lastErrorMessage ?? null,
    };
  });

  // Sort deterministically: primary first (if enabled, or any flagged primary), then priority
  const sorted = [...merged].sort((a, b) => {
    if (a.isPrimary !== b.isPrimary) return a.isPrimary ? -1 : 1;
    return a.priority - b.priority;
  });

  // Ensure exact 1..4 unique priorities and at most one primary (prefer first enabled)
  const primaryCandidate =
    sorted.find((s) => s.isPrimary && s.enabled) ||
    sorted.find((s) => s.enabled) ||
    sorted[0];

  const finalSlots = sorted
    .map((s, idx) => ({
      ...s,
      isPrimary: s.slotId === primaryCandidate?.slotId,
      priority: idx + 1,
    }))
    .sort((a, b) => a.priority - b.priority);

  return {
    slots: finalSlots,
    autoFallbackEnabled: raw.autoFallbackEnabled !== false,
    updatedAt: raw.updatedAt,
  };
}

export function getOrderedAiSlotsForDisplay(
  settings?: Partial<AiExtractionSettings> | null
): AiExtractionModelSlot[] {
  const norm = normalizeAiExtractionSettings(settings);
  return [...norm.slots].sort((a, b) => a.priority - b.priority);
}

export function getOrderedActiveModels(
  settings?: Partial<AiExtractionSettings> | null,
  excludeModelIds: string[] = []
): AiExtractionModelSlot[] {
  const norm = normalizeAiExtractionSettings(settings);
  const excluded = new Set(excludeModelIds.map((id) => String(id).trim()));
  const active = [...norm.slots]
    .filter((s) => s.enabled && s.availabilityStatus !== 'unavailable' && !excluded.has(s.modelId))
    .sort((a, b) => {
      if (a.isPrimary !== b.isPrimary) return a.isPrimary ? -1 : 1;
      return a.priority - b.priority;
    });

  if (!norm.autoFallbackEnabled && active.length > 1) {
    return [active[0]];
  }
  return active;
}

export function setPrimaryAiModel(
  settings: Partial<AiExtractionSettings> | null | undefined,
  targetSlotId: AiExtractionModelSlot['slotId']
): AiExtractionSettings {
  const norm = normalizeAiExtractionSettings(settings);
  const target = norm.slots.find((s) => s.slotId === targetSlotId);
  if (!target) return norm;

  const others = norm.slots
    .filter((s) => s.slotId !== targetSlotId)
    .sort((a, b) => a.priority - b.priority);

  const reordered: AiExtractionModelSlot[] = [
    { ...target, enabled: true, isPrimary: true, priority: 1 },
    ...others.map((s, idx) => ({
      ...s,
      isPrimary: false,
      priority: idx + 2,
    })),
  ];

  return {
    ...norm,
    slots: reordered,
    updatedAt: new Date().toISOString(),
  };
}

export function toggleAiModelEnabled(
  settings: Partial<AiExtractionSettings> | null | undefined,
  targetSlotId: AiExtractionModelSlot['slotId'],
  enabled: boolean
): AiExtractionSettings {
  const norm = normalizeAiExtractionSettings(settings);
  const updated = norm.slots.map((s) =>
    s.slotId === targetSlotId
      ? {
          ...s,
          enabled,
          availabilityStatus: (enabled
            ? s.availabilityStatus === 'disabled'
              ? 'unknown'
              : s.availabilityStatus
            : 'disabled') as AiModelAvailabilityStatus,
        }
      : s
  );

  return normalizeAiExtractionSettings({
    ...norm,
    slots: updated,
    updatedAt: new Date().toISOString(),
  });
}

export function moveAiModelPriority(
  settings: Partial<AiExtractionSettings> | null | undefined,
  targetSlotId: AiExtractionModelSlot['slotId'],
  direction: 'up' | 'down'
): AiExtractionSettings {
  const norm = normalizeAiExtractionSettings(settings);
  const ordered = [...norm.slots].sort((a, b) => a.priority - b.priority);
  const idx = ordered.findIndex((s) => s.slotId === targetSlotId);
  if (idx === -1) return norm;

  const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
  if (swapIdx < 0 || swapIdx >= ordered.length) return norm;

  const temp = ordered[idx];
  ordered[idx] = ordered[swapIdx];
  ordered[swapIdx] = temp;

  const reassigned = ordered.map((s, i) => ({
    ...s,
    isPrimary: i === 0,
    priority: i + 1,
    enabled: i === 0 ? true : s.enabled,
  }));

  return normalizeAiExtractionSettings({
    ...norm,
    slots: reassigned,
    updatedAt: new Date().toISOString(),
  });
}

export function recordAiExtractionAttemptsInSettings(
  settings: Partial<AiExtractionSettings> | null | undefined,
  attempts: AiExtractionAttemptRecord[]
): AiExtractionSettings {
  const norm = normalizeAiExtractionSettings(settings);
  if (!Array.isArray(attempts) || attempts.length === 0) return norm;

  const nowIso = new Date().toISOString();
  const byModel = new Map<string, AiExtractionAttemptRecord>();
  for (const att of attempts) {
    if (att && att.modelId) {
      byModel.set(att.modelId, att);
    }
  }

  const nextSlots: AiExtractionModelSlot[] = norm.slots.map((slot) => {
    const att = byModel.get(slot.modelId);
    if (!att || att.status === 'skipped') return slot;

    if (att.status === 'success') {
      return {
        ...slot,
        availabilityStatus: 'available',
        lastCheckedAt: nowIso,
        lastSuccessfulAt: nowIso,
        lastErrorCode: null,
        lastErrorStatus: null,
        lastErrorMessage: null,
      };
    }

    let nextAvailability: AiModelAvailabilityStatus = slot.availabilityStatus;
    let nextEnabled = slot.enabled;

    if (att.errorCategory === 'unsupported_model') {
      nextAvailability = 'unavailable';
      nextEnabled = false;
    } else if (att.errorCategory === 'quota_exceeded') {
      nextAvailability = 'quota_exhausted';
    } else if (att.errorCategory === 'rate_limited' || att.errorCategory === 'timeout') {
      nextAvailability = 'rate_limited';
    }

    return {
      ...slot,
      enabled: nextEnabled,
      availabilityStatus: nextAvailability,
      lastCheckedAt: nowIso,
      lastErrorAt: nowIso,
      lastErrorCode: att.errorCode || att.errorCategory || null,
      lastErrorStatus: att.errorStatus ?? null,
      lastErrorMessage: att.errorMessage || null,
    };
  });

  return normalizeAiExtractionSettings({
    ...norm,
    slots: nextSlots,
    updatedAt: nowIso,
  });
}

export function getSlotRoleLabel(slot: AiExtractionModelSlot): string {
  if (slot.isPrimary || slot.priority === 1) return 'Primary Model';
  return `Backup #${slot.priority - 1}`;
}
