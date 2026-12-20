export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

const DEFAULT_MAX_REQUESTS = 15;
const DEFAULT_WINDOW_MS = 10 * 60 * 1000;
const MAX_BUCKETS = 2000;

const buckets = new Map<string, number[]>();

export function clientKeyFromRequest(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first.slice(0, 64);
  }
  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp.slice(0, 64);
  return "local";
}

function pruneOldEntries(now: number, windowMs: number) {
  for (const [key, timestamps] of buckets) {
    const kept = timestamps.filter((ts) => now - ts < windowMs);
    if (kept.length === 0) buckets.delete(key);
    else buckets.set(key, kept);
  }
  if (buckets.size > MAX_BUCKETS) {
    const overflow = buckets.size - MAX_BUCKETS;
    let removed = 0;
    for (const key of buckets.keys()) {
      buckets.delete(key);
      removed += 1;
      if (removed >= overflow) break;
    }
  }
}

export function checkRateLimit(
  namespace: string,
  clientKey: string,
  options?: { max?: number; windowMs?: number; now?: number },
): RateLimitResult {
  const max = options?.max ?? DEFAULT_MAX_REQUESTS;
  const windowMs = options?.windowMs ?? DEFAULT_WINDOW_MS;
  const now = options?.now ?? Date.now();
  const bucketKey = `${namespace}:${clientKey}`;

  pruneOldEntries(now, windowMs);
  const history = (buckets.get(bucketKey) ?? []).filter((ts) => now - ts < windowMs);

  if (history.length >= max) {
    const oldest = history[0] ?? now;
    const retryAfterSeconds = Math.max(1, Math.ceil((windowMs - (now - oldest)) / 1000));
    buckets.set(bucketKey, history);
    return { allowed: false, remaining: 0, retryAfterSeconds };
  }

  history.push(now);
  buckets.set(bucketKey, history);
  return { allowed: true, remaining: Math.max(0, max - history.length), retryAfterSeconds: 0 };
}

export function checkReportRateLimit(
  key: string,
  options?: { max?: number; windowMs?: number; now?: number },
): RateLimitResult {
  const envMax = Number(process.env.REPORT_RATE_LIMIT_MAX);
  const max = options?.max ?? (Number.isFinite(envMax) && envMax > 0 ? Math.floor(envMax) : DEFAULT_MAX_REQUESTS);
  return checkRateLimit("reports", key, { ...options, max });
}

export function rateLimitResponse(message: string, retryAfterSeconds: number): Response {
  return new Response(JSON.stringify({ error: message }), {
    status: 429,
    headers: {
      "content-type": "application/json",
      "cache-control": "no-store, max-age=0",
      "retry-after": String(retryAfterSeconds),
    },
  });
}

export function resetRateLimitsForTest() {
  buckets.clear();
}
