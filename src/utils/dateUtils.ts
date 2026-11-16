/**
 * Centralized 12-Hour Time & Date-Time Formatting Utilities
 *
 * Ensures all displayed times across Dashboard, Sales, Purchases, Invoices,
 * Repairs, Expenses, Payments, Due Collections, Salesman Handovers, Reports,
 * PDFs, A4 Prints, and Thermal Receipts use 12-hour AM/PM format
 * (e.g. 14:30 -> 2:30 PM, 09:15 -> 9:15 AM) while keeping stored timestamps
 * and date filter calculations completely unchanged.
 */

/**
 * Converts a 24-hour time string or datetime string into 12-hour format with AM/PM.
 * Examples:
 *   "14:30" -> "2:30 PM"
 *   "09:15" -> "9:15 AM"
 *   "2026-09-26 14:30" -> "2:30 PM"
 *   "2026-09-26T09:15:00" -> "9:15 AM"
 *   "00:05" -> "12:05 AM"
 *   "12:30" -> "12:30 PM"
 */
export function formatTime12h(
  rawTimeOrDateStr?: string | null,
  fallbackTime: string = ''
): string {
  if (!rawTimeOrDateStr) return fallbackTime;
  const trimmed = String(rawTimeOrDateStr).trim();
  if (!trimmed) return fallbackTime;

  // Match HH:MM or HH:MM:SS with optional AM/PM suffix
  const timeMatch = trimmed.match(/(?:^|[T\s,])(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM|am|pm)?\b/);
  if (timeMatch) {
    const rawHours = parseInt(timeMatch[1], 10);
    const minutes = timeMatch[2];
    const existingMeridiem = timeMatch[4] ? timeMatch[4].toUpperCase() : null;

    if (!isNaN(rawHours) && rawHours >= 0 && rawHours <= 23) {
      if (existingMeridiem) {
        const h12 = rawHours % 12 || 12;
        return `${h12}:${minutes} ${existingMeridiem}`;
      }
      const ampm = rawHours >= 12 ? 'PM' : 'AM';
      const h12 = rawHours % 12 || 12;
      return `${h12}:${minutes} ${ampm}`;
    }
  }

  return fallbackTime;
}

/**
 * Splits a stored date or datetime string into { date, time, full, hasExplicitTime }
 * where `time` is formatted in 12-hour AM/PM format.
 * Does NOT alter the underlying stored date or timezone.
 */
export function splitDateTime12h(
  rawDateStr?: string | null,
  fallbackTime: string = ''
): {
  date: string;
  time: string;
  full: string;
  hasExplicitTime: boolean;
} {
  if (!rawDateStr) {
    return {
      date: '',
      time: fallbackTime,
      full: fallbackTime,
      hasExplicitTime: false,
    };
  }

  const trimmed = String(rawDateStr).trim();
  if (!trimmed || trimmed === 'N/A' || trimmed === '-') {
    return {
      date: trimmed,
      time: fallbackTime,
      full: trimmed,
      hasExplicitTime: false,
    };
  }

  // Extract YYYY-MM-DD if present at start
  const dateMatch = trimmed.match(/^(\d{4}-\d{2}-\d{2})/);
  const datePart = dateMatch
    ? dateMatch[1]
    : trimmed.split(/[T\s]/)[0] || trimmed;

  const extractedTime = formatTime12h(trimmed, '');
  const hasExplicitTime = Boolean(extractedTime);
  const finalTime = extractedTime || fallbackTime;

  const full = finalTime ? `${datePart} ${finalTime}` : datePart;

  return {
    date: datePart,
    time: finalTime,
    full,
    hasExplicitTime,
  };
}

/**
 * Formats a stored date or datetime string for display using 12-hour AM/PM time.
 * - If the stored value includes a time (e.g. "2026-09-26 14:30"), returns "2026-09-26 2:30 PM".
 * - If the stored value is date-only (e.g. "2026-09-26") and `fallbackTime` is provided,
 *   appends `fallbackTime`; otherwise returns the date string cleanly.
 */
export function formatDateTime12h(
  rawDateStr?: string | null,
  options?: {
    fallbackTime?: string;
    separator?: string;
  }
): string {
  if (!rawDateStr) return '';
  const trimmed = String(rawDateStr).trim();
  if (!trimmed || trimmed === 'N/A' || trimmed === '-') return trimmed;

  const fallbackTime = options?.fallbackTime ?? '';
  const separator = options?.separator ?? ' ';
  const { date, time } = splitDateTime12h(trimmed, fallbackTime);

  if (date && time) {
    return `${date}${separator}${time}`;
  }
  return date || trimmed;
}

/**
 * Returns the current local time formatted in 12-hour AM/PM format (e.g. "2:30 PM").
 */
export function getCurrentTime12h(includeSeconds: boolean = false): string {
  const now = new Date();
  const h24 = now.getHours();
  const m = String(now.getMinutes()).padStart(2, '0');
  const s = String(now.getSeconds()).padStart(2, '0');
  const ampm = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 || 12;
  return includeSeconds ? `${h12}:${m}:${s} ${ampm}` : `${h12}:${m} ${ampm}`;
}

/**
 * Sanitizes invoice notes for customer-facing displays (Thermal, A4, PDF, PNG, WhatsApp).
 * Ensures internal backend accounting tags such as settlement dates or card fee calculations
 * are never shown to the customer, while preserving original customer notes, auth references, etc.
 */
export function sanitizeCustomerNotes(notes?: string | null): string {
  if (!notes) return '';
  return String(notes)
    .replace(/\[Settlement Date:\s*[^\]]+\]/gi, '')
    .replace(/\[Card POS Fee:[^\]]+\]/gi, '')
    .trim();
}

export const BAHRAIN_TIMEZONE = 'Asia/Bahrain';
const BAHRAIN_UTC_OFFSET_MS = 3 * 60 * 60 * 1000;

function extractBahrainParts(date: Date): {
  year: string;
  month: string;
  day: string;
  hour: string;
  minute: string;
  second: string;
} {
  try {
    const formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone: BAHRAIN_TIMEZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    });
    const parts = formatter.formatToParts(date);
    const getPart = (type: string) => parts.find((p) => p.type === type)?.value || '';
    const year = getPart('year');
    const month = getPart('month');
    const day = getPart('day');
    let hour = getPart('hour');
    if (hour === '24') hour = '00';
    const minute = getPart('minute');
    const second = getPart('second');
    if (year && month && day && hour && minute && second) {
      return { year, month, day, hour, minute, second };
    }
  } catch {
    // Fall back to fixed UTC+3 arithmetic if Intl timezone data is unavailable
  }

  const shifted = new Date(date.getTime() + BAHRAIN_UTC_OFFSET_MS);
  return {
    year: String(shifted.getUTCFullYear()).padStart(4, '0'),
    month: String(shifted.getUTCMonth() + 1).padStart(2, '0'),
    day: String(shifted.getUTCDate()).padStart(2, '0'),
    hour: String(shifted.getUTCHours()).padStart(2, '0'),
    minute: String(shifted.getUTCMinutes()).padStart(2, '0'),
    second: String(shifted.getUTCSeconds()).padStart(2, '0'),
  };
}

/** Returns current date in Bahrain (Asia/Bahrain, UTC+3) as YYYY-MM-DD */
export function getBahrainNowDate(date: Date = new Date()): string {
  const { year, month, day } = extractBahrainParts(date);
  return `${year}-${month}-${day}`;
}

/** Returns current time in Bahrain (Asia/Bahrain, UTC+3) as HH:mm or HH:mm:ss */
export function getBahrainNowTime(includeSeconds: boolean = false, date: Date = new Date()): string {
  const { hour, minute, second } = extractBahrainParts(date);
  return includeSeconds ? `${hour}:${minute}:${second}` : `${hour}:${minute}`;
}

/** Returns current date & time in Bahrain (Asia/Bahrain, UTC+3) as YYYY-MM-DD HH:mm */
export function getBahrainNowDateTime(date: Date = new Date()): string {
  const { year, month, day, hour, minute } = extractBahrainParts(date);
  return `${year}-${month}-${day} ${hour}:${minute}`;
}

/** Returns current date & time in Bahrain (Asia/Bahrain, UTC+3) as YYYY-MM-DD HH:mm:ss */
export function getBahrainNowDateTimeFull(date: Date = new Date()): string {
  const { year, month, day, hour, minute, second } = extractBahrainParts(date);
  return `${year}-${month}-${day} ${hour}:${minute}:${second}`;
}

/**
 * Formats any stored timestamp into Bahrain local date-time (YYYY-MM-DD HH:mm).
 * - ISO timestamps with explicit timezone (e.g. ending in "Z" or "+00:00") are converted to Asia/Bahrain (UTC+3).
 * - Already-naive local timestamps ("YYYY-MM-DD HH:mm" or "YYYY-MM-DD") are preserved without double-shifting.
 */
export function formatBahrainDateTime(rawDateStr?: string | null): string {
  if (!rawDateStr) return '';
  const trimmed = String(rawDateStr).trim();
  if (!trimmed || trimmed === 'N/A' || trimmed === '-') return trimmed;

  const hasExplicitTz = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(trimmed);
  if (hasExplicitTz) {
    const parsed = new Date(trimmed);
    if (!isNaN(parsed.getTime())) {
      return getBahrainNowDateTime(parsed);
    }
  }

  // Already a naive YYYY-MM-DD HH:mm(:ss)? local datetime — normalize spacing to YYYY-MM-DD HH:mm
  const localMatch = trimmed.match(/^(\d{4}-\d{2}-\d{2})(?:[T\s](\d{2}):(\d{2})(?::(\d{2}))?)?/);
  if (localMatch) {
    const datePart = localMatch[1];
    if (localMatch[2] && localMatch[3]) {
      return `${datePart} ${localMatch[2]}:${localMatch[3]}`;
    }
    return datePart;
  }

  const parsedFallback = new Date(trimmed);
  if (!isNaN(parsedFallback.getTime())) {
    return getBahrainNowDateTime(parsedFallback);
  }
  return trimmed;
}

/**
 * Parses either an explicit-timezone ISO string or a Bahrain local datetime string ("YYYY-MM-DD HH:mm")
 * into epoch milliseconds on a consistent UTC timeline.
 */
export function parseBahrainTimestampMs(rawDateStr?: string | null): number {
  if (!rawDateStr) return 0;
  const trimmed = String(rawDateStr).trim();
  if (!trimmed) return 0;

  if (/(?:Z|[+-]\d{2}:?\d{2})$/i.test(trimmed)) {
    const ms = new Date(trimmed).getTime();
    return isNaN(ms) ? 0 : ms;
  }

  const localMatch = trimmed.match(
    /^(\d{4})-(\d{2})-(\d{2})(?:[T\s](\d{1,2}):(\d{2})(?::(\d{2}))?)?/
  );
  if (localMatch) {
    const year = parseInt(localMatch[1], 10);
    const month = parseInt(localMatch[2], 10) - 1;
    const day = parseInt(localMatch[3], 10);
    const hour = localMatch[4] ? parseInt(localMatch[4], 10) : 0;
    const minute = localMatch[5] ? parseInt(localMatch[5], 10) : 0;
    const second = localMatch[6] ? parseInt(localMatch[6], 10) : 0;
    return Date.UTC(year, month, day, hour, minute, second) - BAHRAIN_UTC_OFFSET_MS;
  }

  const fallbackMs = new Date(trimmed).getTime();
  return isNaN(fallbackMs) ? 0 : fallbackMs;
}

