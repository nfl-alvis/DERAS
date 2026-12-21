export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

const DEFAULT_MAX_REQUESTS = 15;
const DEFAULT_WINDOW_MS = 10 * 60 * 1000;
const MAX_BUCKETS = 2000;

const buckets = new Map<string, { timestamps: number[]; windowMs: number }>();

export function clientKeyFromRequest(request: Request): string {
  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp.slice(0, 64);
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first.slice(0, 64);
  }
  return "local";
}

function pruneOldEntries(now: number) {
  for (const [key, entry] of buckets) {
    const kept = entry.timestamps.filter((ts) => now - ts < entry.windowMs);
    if (kept.length === 0) buckets.delete(key);
    else entry.timestamps = kept;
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

  pruneOldEntries(now);
  const existing = buckets.get(bucketKey);
  const history = (existing?.timestamps ?? []).filter((ts) => now - ts < windowMs);

  if (history.length >= max) {
    const oldest = history[0] ?? now;
    const retryAfterSeconds = Math.max(1, Math.ceil((windowMs - (now - oldest)) / 1000));
    buckets.set(bucketKey, { timestamps: history, windowMs });
    return { allowed: false, remaining: 0, retryAfterSeconds };
  }

  history.push(now);
  buckets.set(bucketKey, { timestamps: history, windowMs });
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

interface UpstashConfig {
  url: string;
  token: string;
}

function getUpstashConfig(): UpstashConfig | null {
  const url = process.env.UPSTASH_REDIS_REST_URL?.trim().replace(/\/+$/, "");
  const token = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();
  if (!url || !token) return null;
  if (!/^https?:\/\//i.test(url)) return null;
  return { url, token };
}

function safeBucketSegment(value: string): string {
  return value.replace(/[^a-zA-Z0-9._:-]/g, "_").slice(0, 64) || "local";
}

export async function checkRateLimitAsync(
  namespace: string,
  clientKey: string,
  options?: { max?: number; windowMs?: number; now?: number; fetchImplementation?: typeof fetch },
): Promise<RateLimitResult> {
  const upstash = getUpstashConfig();
  if (!upstash) {
    return checkRateLimit(namespace, clientKey, options);
  }

  const max = options?.max ?? DEFAULT_MAX_REQUESTS;
  const windowMs = options?.windowMs ?? DEFAULT_WINDOW_MS;
  const key = `deras:rl:${safeBucketSegment(namespace)}:${safeBucketSegment(clientKey)}`;
  const fetchFn = options?.fetchImplementation ?? fetch;

  try {
    const response = await fetchFn(`${upstash.url}/pipeline`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${upstash.token}`,
        "content-type": "application/json",
      },
      body: JSON.stringify([
        ["INCR", key],
        ["PTTL", key],
      ]),
      signal: AbortSignal.timeout(2000),
      cache: "no-store",
    });
    if (!response.ok) {
      return checkRateLimit(namespace, clientKey, options);
    }
    const payload = (await response.json()) as Array<{ result?: unknown; error?: string }>;
    if (!Array.isArray(payload) || payload.length < 2) {
      return checkRateLimit(namespace, clientKey, options);
    }
    const count = Number(payload[0]?.result);
    let pttl = Number(payload[1]?.result);
    if (!Number.isFinite(count) || count < 1) {
      return checkRateLimit(namespace, clientKey, options);
    }
    if (!Number.isFinite(pttl) || pttl < 0) {
      pttl = windowMs;
      await fetchFn(`${upstash.url}/pexpire/${encodeURIComponent(key)}/${Math.max(1000, Math.floor(windowMs))}`, {
        method: "POST",
        headers: { authorization: `Bearer ${upstash.token}` },
        signal: AbortSignal.timeout(1500),
        cache: "no-store",
      }).catch(() => undefined);
    }
    if (count > max) {
      return {
        allowed: false,
        remaining: 0,
        retryAfterSeconds: Math.max(1, Math.ceil(pttl / 1000)),
      };
    }
    return {
      allowed: true,
      remaining: Math.max(0, max - count),
      retryAfterSeconds: 0,
    };
  } catch {
    return checkRateLimit(namespace, clientKey, options);
  }
}

export async function checkReportRateLimitAsync(
  key: string,
  options?: { max?: number; windowMs?: number; now?: number; fetchImplementation?: typeof fetch },
): Promise<RateLimitResult> {
  const envMax = Number(process.env.REPORT_RATE_LIMIT_MAX);
  const max = options?.max ?? (Number.isFinite(envMax) && envMax > 0 ? Math.floor(envMax) : DEFAULT_MAX_REQUESTS);
  return checkRateLimitAsync("reports", key, { ...options, max });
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
