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
  // Prefer platform-set Vercel header (cannot be forged by end-users on Vercel).
  const vercelIp = request.headers.get("x-vercel-forwarded-for")?.split(",")[0]?.trim();
  if (vercelIp) return vercelIp.slice(0, 64);
  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp.slice(0, 64);
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const parts = forwarded.split(",").map((item) => item.trim()).filter(Boolean);
    const chosen = parts[parts.length - 1];
    if (chosen) return chosen.slice(0, 64);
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
    // Evict lowest-activity entries first so active blocked buckets cannot be rotated out.
    const candidates = [...buckets.entries()]
      .sort((a, b) => a[1].timestamps.length - b[1].timestamps.length);
    for (let i = 0; i < overflow && i < candidates.length; i += 1) {
      buckets.delete(candidates[i][0]);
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
  return encodeURIComponent(value).replace(/%/g, "_").slice(0, 64) || "local";
}

const RATE_LIMIT_LUA =
  "local c = redis.call('INCR', KEYS[1]); if c == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]); end; local t = redis.call('PTTL', KEYS[1]); if t < 0 then redis.call('PEXPIRE', KEYS[1], ARGV[1]); t = tonumber(ARGV[1]); end; return {c, t}";
let lastUpstashWarnAt = 0;

function warnUpstashFallback(reason: string): void {
  const now = Date.now();
  if (now - lastUpstashWarnAt < 60_000) return;
  lastUpstashWarnAt = now;
  console.warn("[DERAS rate-limit] Upstash fallback to in-memory:", reason);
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
  const windowMs = Math.max(1000, Math.floor(options?.windowMs ?? DEFAULT_WINDOW_MS));
  const key = `deras:rl:${safeBucketSegment(namespace)}:${safeBucketSegment(clientKey)}`;
  const fetchFn = options?.fetchImplementation ?? fetch;

  try {
    const response = await fetchFn(upstash.url, {
      method: "POST",
      headers: {
        authorization: `Bearer ${upstash.token}`,
        "content-type": "application/json",
      },
      body: JSON.stringify(["EVAL", RATE_LIMIT_LUA, 1, key, windowMs]),
      signal: AbortSignal.timeout(2000),
      cache: "no-store",
    });
    if (!response.ok) {
      warnUpstashFallback(`HTTP ${response.status}`);
      return checkRateLimit(namespace, clientKey, options);
    }
    const payload = (await response.json()) as { result?: unknown; error?: string };
    if (!payload || payload.error || !Array.isArray(payload.result) || payload.result.length < 2) {
      warnUpstashFallback(payload?.error || "malformed response");
      return checkRateLimit(namespace, clientKey, options);
    }
    const count = Number(payload.result[0]);
    const pttl = Number(payload.result[1]);
    if (!Number.isFinite(count) || count < 1 || !Number.isFinite(pttl) || pttl < 0) {
      warnUpstashFallback("invalid counter/pttl");
      return checkRateLimit(namespace, clientKey, options);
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
  } catch (error) {
    warnUpstashFallback(error instanceof Error ? error.message : "network error");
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
