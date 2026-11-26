/**
 * Shop-specific Sales Invoice Prefix & Numbering Utilities
 *
 * Rules:
 * - Normal Sales Invoice prefix is derived automatically from the first three meaningful
 *   alphabetic letters of each individual shop's registered name:
 *     - "Quick Line Phone"     -> "QLI"  (QLI-1001)
 *     - "Rahman Mobile Center" -> "RAH"  (RAH-1001)
 *     - "Al Amin Electronics"  -> "ALA"  (ALA-1001)
 * - Never hardcodes a global shop prefix across shops.
 * - Never renumbers existing historical invoices.
 * - Keeps Repair (REP-...) and Sale Order (SO-...) numbering completely separate.
 */

const STOP_CHAR_REGEX = /[^A-Za-z]/g;

/**
 * Generates a 3-letter uppercase invoice prefix from an individual shop's registered name.
 * Falls back to 'INV' only if the shop name contains no Latin alphabetic characters.
 */
export function generateShopInvoicePrefix(shopName?: string | null): string {
  const raw = String(shopName || '').trim();
  if (!raw) return 'INV';

  // Normalize whitespace & extract alphabetic words
  const normalizedWords = raw
    .replace(/[^A-Za-z\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  if (normalizedWords.length >= 2) {
    const firstWordLower = normalizedWords[0].toLowerCase();
    const secondWordLower = normalizedWords[1].toLowerCase();
    // Preserve established Quick Line -> QLI convention without applying it to any other shop
    if (firstWordLower === 'quick' && secondWordLower.startsWith('line')) {
      return 'QLI';
    }
  }

  // Extract first three meaningful alphabetic letters from the shop's name
  const lettersOnly = raw.replace(STOP_CHAR_REGEX, '').toUpperCase();
  if (lettersOnly.length >= 3) {
    return lettersOnly.slice(0, 3);
  }
  if (lettersOnly.length > 0) {
    return lettersOnly.padEnd(3, 'X');
  }

  // Fallback for numeric-only names (e.g., "786") before generic INV
  const alnumOnly = raw.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  if (alnumOnly.length >= 3) {
    return alnumOnly.slice(0, 3);
  }
  if (alnumOnly.length > 0) {
    return alnumOnly.padEnd(3, 'X');
  }

  return 'INV';
}

/**
 * Formats a shop invoice number as `<PREFIX>-<SEQ>` (e.g. `RAH-1001`).
 */
export function formatShopInvoiceNumber(prefix: string, sequence: number): string {
  const cleanPrefix = String(prefix || 'INV')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '') || 'INV';
  const seqNum = Math.max(1, Math.floor(Number(sequence) || 1001));
  return `${cleanPrefix}-${seqNum}`;
}

/**
 * Extracts the trailing numeric sequence from legacy or prefixed invoice numbers:
 * - "1001"               -> 1001
 * - "2043"               -> 2043
 * - "QLI-1001"           -> 1001
 * - "RAH-1002"           -> 1002
 * - "ALA-1001"           -> 1001
 * - "QLP-INV-2026-0044"  -> 44
 * - "INV-1005"           -> 1005
 * - "BR2-1042"           -> 1042
 */
export function parseInvoiceSequenceNumber(invStr?: string | null): number {
  if (!invStr) return 0;
  const trimmed = String(invStr).trim();
  if (!trimmed) return 0;

  if (/^\d+$/.test(trimmed)) {
    return parseInt(trimmed, 10) || 0;
  }

  const trailingAfterSeparator = trimmed.match(/[-/](\d+)$/);
  if (trailingAfterSeparator && trailingAfterSeparator[1]) {
    return parseInt(trailingAfterSeparator[1], 10) || 0;
  }

  const trailingDigits = trimmed.match(/(\d+)$/);
  if (trailingDigits && trailingDigits[1]) {
    return parseInt(trailingDigits[1], 10) || 0;
  }

  const anyDigits = trimmed.match(/(\d+)/);
  if (anyDigits && anyDigits[1]) {
    return parseInt(anyDigits[1], 10) || 0;
  }

  return 0;
}

/**
 * Strips known invoice prefixes to create a clean voucher suffix (e.g. `QLI-1001` -> `QLI-1001`,
 * `QLP-INV-2026-0044` -> `2026-0044`).
 */
export function getInvoiceVoucherSuffix(invoiceNumber?: string | null): string {
  return String(invoiceNumber || '').replace(/^QLP-INV-/i, '');
}
