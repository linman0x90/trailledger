/**
 * Readable text for anything thrown. Supabase errors are plain objects with a
 * `message`, not Error instances, so `String(e)` would give "[object Object]".
 */
export function errorMessage(e: unknown, fallback = 'Something went wrong. Please try again.'): string {
  if (typeof e === 'string' && e) return e;
  if (e && typeof e === 'object' && 'message' in e && typeof e.message === 'string' && e.message) return e.message;
  return fallback;
}
