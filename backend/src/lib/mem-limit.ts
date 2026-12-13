/**
 * Cheap per-server-instance fixed-window limiter (no database). Used for high-frequency student calls
 * (autosave, integrity events, burst signup/login) where a database write per request would saturate Postgres.
 */
const buckets = new Map<string, { count: number; resetAt: number }>();

function pruneIfNeeded(now: number) {
  if (buckets.size > 10_000) {
    buckets.forEach((b, k) => {
      if (b.resetAt <= now) buckets.delete(k);
    });
  }
}

export function memHit(key: string, limit: number, windowMs: number, now: number = Date.now()): boolean {
  pruneIfNeeded(now);
  const b = buckets.get(key);
  if (!b || b.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  b.count += 1;
  return b.count <= limit;
}

/** Checks if a counter has already exceeded `limit` without incrementing it. */
export function memRetryAfterSec(key: string, limit: number, now: number = Date.now()): number {
  const b = buckets.get(key);
  if (!b || b.resetAt <= now || b.count < limit) return 0;
  return Math.max(1, Math.ceil((b.resetAt - now) / 1000));
}

export function memClearKey(key: string) {
  buckets.delete(key);
}

export function clearMemLimits() {
  buckets.clear();
}
