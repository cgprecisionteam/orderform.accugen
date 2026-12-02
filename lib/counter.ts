/**
 * Stateless order ID generator — safe for Vercel (no filesystem access).
 * Format: REQ-DDMMYYYY-HHMMSS in the lab's timezone (India), e.g. REQ-10042026-143022.
 * Vercel servers run in UTC, so the timezone is set explicitly.
 */
export function generateRequestId(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
  const get = (type: string) => parts.find(p => p.type === type)!.value;

  return `REQ-${get('day')}${get('month')}${get('year')}-${get('hour')}${get('minute')}${get('second')}`;
}
