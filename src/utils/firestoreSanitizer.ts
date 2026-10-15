/**
 * Utility to safely and recursively clean payloads before writing to Firebase Firestore.
 * 
 * Rules:
 * 1. Omit all properties whose values are `undefined` from objects.
 * 2. In arrays, replace `undefined` with `null` so index positions are preserved.
 * 3. Preserve primitives (string, number, boolean, null), Dates (as ISO string), and nested plain objects/arrays.
 * 4. Never mutate the original input object.
 */
export function sanitizeForFirestore<T>(data: T): T {
  if (data === undefined) {
    return null as any;
  }
  if (data === null || typeof data !== 'object') {
    return data;
  }
  if (data instanceof Date) {
    return data.toISOString() as any;
  }
  if (Array.isArray(data)) {
    return data.map((item) => (item === undefined ? null : sanitizeForFirestore(item))) as any;
  }
  const result: Record<string, any> = {};
  for (const [key, value] of Object.entries(data as Record<string, any>)) {
    if (value !== undefined) {
      result[key] = sanitizeForFirestore(value);
    }
  }
  return result as T;
}
