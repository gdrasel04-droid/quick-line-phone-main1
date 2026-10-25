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
