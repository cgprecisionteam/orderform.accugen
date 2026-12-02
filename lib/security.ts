/**
 * Server-side safety helpers shared by the API routes and the upload router.
 */

/** Escape a value for safe use inside HTML text or a quoted attribute. */
export function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function isValidEmail(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 254 && /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]+$/.test(value);
}

/** Only links to files stored on our UploadThing app are allowed in emails. */
const ALLOWED_FILE_HOSTS = ['utfs.io'];
const ALLOWED_FILE_HOST_SUFFIXES = ['.ufs.sh'];

export function isAllowedFileUrl(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password) return false;
    const host = url.hostname.toLowerCase();
    return ALLOWED_FILE_HOSTS.includes(host) || ALLOWED_FILE_HOST_SUFFIXES.some(s => host.endsWith(s));
  } catch {
    return false;
  }
}

/** Returns the name of the first field longer than its limit, if any. */
export function tooLongField(fields: Record<string, unknown>, limits: Record<string, number>): string | undefined {
  return Object.keys(limits).find(key => {
    const value = fields[key];
    return value != null && (typeof value !== 'string' || value.length > limits[key]);
  });
}

/** Best-effort client IP from proxy headers (Vercel sets x-forwarded-for). */
export function clientIp(req: { headers?: { get(name: string): string | null } } | undefined): string {
  const forwarded = req?.headers?.get?.('x-forwarded-for');
  return forwarded?.split(',')[0].trim() || req?.headers?.get?.('x-real-ip') || 'unknown';
}

/**
 * In-memory sliding-window rate limiter. State lives per server instance, so on
 * Vercel this limits bursts rather than giving a global guarantee.
 */
const hits = new Map<string, number[]>();

export function rateLimited(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now();
  const recent = (hits.get(key) ?? []).filter(t => now - t < windowMs);
  if (recent.length >= limit) {
    hits.set(key, recent);
    return true;
  }
  recent.push(now);
  hits.set(key, recent);
  if (hits.size > 10_000) {
    hits.forEach((times, k) => {
      if (!times.some(t => now - t < windowMs)) hits.delete(k);
    });
  }
  return false;
}

export const TEN_MINUTES = 10 * 60 * 1000;
export const ONE_HOUR = 60 * 60 * 1000;
