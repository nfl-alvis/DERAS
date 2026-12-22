import type { WeatherReading } from "@/types/deras";
import { parseAdm4 } from "@/lib/validation";

const DEFAULT_CACHE_MINUTES = 15;
const NEGATIVE_CACHE_MS = 30_000;
const DEFAULT_BMKG_URL = "https://api.bmkg.go.id/publik/prakiraan-cuaca";
const MAX_CACHE_ENTRIES = 200;
const cache = new Map<string, WeatherReading>();
const negativeCache = new Map<string, number>();

export function getWeatherCacheMs(overrideMinutes?: number): number {
  const configured = overrideMinutes ?? Number(process.env.BMKG_CACHE_MINUTES);
  const minutes = Number.isFinite(configured) && configured > 0 ? Math.min(180, configured) : DEFAULT_CACHE_MINUTES;
  return Math.round(minutes * 60_000);
}

export function rainScoreForCondition(condition: string): number {
  const value = condition.toLocaleLowerCase("id-ID");
  if (/petir|ekstrem|badai|thunderstorm|lightning|severe/.test(value)) return 5;
  if (/sangat lebat|hujan lebat|lebat|heavy rain/.test(value)) return 4;
  if (/hujan sedang|moderate rain/.test(value)) return 3;
  if (/hujan|gerimis|rain|drizzle|shower/.test(value)) return 2;
  return 1;
}

interface ForecastSlot {
  utc_datetime?: string;
  local_datetime?: string;
  weather_desc?: string;
  weather_desc_en?: string;
  weather?: string | number;
  t?: string | number;
  hu?: string | number;
}

export interface SelectedForecast {
  condition: string;
  rain_score: number;
  temperature_c?: number;
  humidity_percent?: number;
  valid_at: string;
  slots: number;
}

function forecastDate(slot: ForecastSlot): Date | null {
  if (slot.utc_datetime) {
    const rawUtc = slot.utc_datetime.trim();
    const normalizedUtc = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}/.test(rawUtc)
      ? `${rawUtc.replace(" ", "T")}Z`
      : rawUtc;
    const utc = new Date(normalizedUtc);
    if (!Number.isNaN(utc.getTime())) return utc;
  }
  if (!slot.local_datetime) return null;
  const normalized = slot.local_datetime.includes("T")
    ? slot.local_datetime
    : slot.local_datetime.replace(" ", "T") + "+07:00";
  const date = new Date(normalized);
  return Number.isNaN(date.getTime()) ? null : date;
}

function flattenForecasts(payload: unknown): ForecastSlot[] {
  const root = payload as { data?: unknown[] } | unknown[];
  const rows = Array.isArray(root) ? root : Array.isArray(root?.data) ? root.data : [];
  const result: ForecastSlot[] = [];
  for (const row of rows) {
    const cuaca = (row as { cuaca?: unknown })?.cuaca;
    if (!Array.isArray(cuaca)) continue;
    for (const day of cuaca) {
      if (!Array.isArray(day)) continue;
      for (const slot of day) {
        if (slot && typeof slot === "object" && !Array.isArray(slot)) result.push(slot as ForecastSlot);
      }
    }
  }
  return result;
}

/** Select the worst condition among available forecasts from now through +3h. */
export function selectNextThreeHourForecast(payload: unknown, now = new Date()): SelectedForecast | null {
  const lowerBound = now.getTime() - 15 * 60_000;
  const upperBound = now.getTime() + 3 * 60 * 60_000;
  const candidates = flattenForecasts(payload)
    .map((slot) => ({ slot, date: forecastDate(slot) }))
    .filter((entry): entry is { slot: ForecastSlot; date: Date } => Boolean(entry.date))
    .filter(({ date }) => date.getTime() >= lowerBound && date.getTime() <= upperBound)
    .sort((a, b) => a.date.getTime() - b.date.getTime());
  if (!candidates.length) return null;
  let selected = candidates[0];
  for (const candidate of candidates.slice(1)) {
    const condition = String(candidate.slot.weather_desc || candidate.slot.weather_desc_en || candidate.slot.weather || "Cerah");
    const selectedCondition = String(selected.slot.weather_desc || selected.slot.weather_desc_en || selected.slot.weather || "Cerah");
    if (rainScoreForCondition(condition) > rainScoreForCondition(selectedCondition)) selected = candidate;
  }
  const condition = String(selected.slot.weather_desc || selected.slot.weather_desc_en || selected.slot.weather || "Cerah");
  const primarySlot = selected.slot;
  const fallbackSlot = candidates[0].slot;
  const parseOptionalMetric = (value: string | number | undefined): number | undefined => {
    if (value === undefined || value === null || String(value).trim() === "") return undefined;
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : undefined;
  };
  return {
    condition,
    rain_score: rainScoreForCondition(condition),
    temperature_c: parseOptionalMetric(primarySlot.t ?? fallbackSlot.t),
    humidity_percent: parseOptionalMetric(primarySlot.hu ?? fallbackSlot.hu),
    valid_at: selected.date.toISOString(),
    slots: candidates.length,
  };
}

/**
 * Safe fallback: never synthesizes heavy rain that could trigger false SIAGA
 * alerts during a BMKG outage. Keeps the last known reading if available,
 * otherwise defaults to neutral rain_score = 1 labeled explicitly as fallback.
 */
function fallbackReading(adm4: string, now = new Date(), lastKnown?: WeatherReading, cacheMinutes?: number): WeatherReading {
  const ttlMs = getWeatherCacheMs(cacheMinutes);
  if (lastKnown) {
    return {
      ...lastKnown,
      condition: lastKnown.condition.includes("(Fallback)")
        ? lastKnown.condition
        : `${lastKnown.condition} (Fallback)`,
      observed_at: lastKnown.observed_at,
      expires_at: new Date(now.getTime() + ttlMs).toISOString(),
      source: "fallback",
      forecast_hours: 3,
    };
  }
  return {
    adm4,
    condition: "Data cuaca belum tersedia (Fallback)",
    rain_score: 1,
    observed_at: now.toISOString(),
    expires_at: new Date(now.getTime() + ttlMs).toISOString(),
    source: "fallback",
    forecast_hours: 3,
  };
}

export async function getBmkgWeather(
  adm4Input: string,
  options: { force?: boolean; fetchImplementation?: typeof fetch; now?: Date; cacheMinutes?: number } = {},
): Promise<WeatherReading> {
  const adm4 = parseAdm4(adm4Input) as string;
  const now = options.now ?? new Date();
  const cached = cache.get(adm4);
  if (!options.force && cached && new Date(cached.expires_at).getTime() > now.getTime()) {
    return { ...cached, source: "cache" };
  }
  const negUntil = negativeCache.get(adm4);
  if (!options.force && negUntil && negUntil > now.getTime()) {
    return fallbackReading(adm4, now, cached, options.cacheMinutes);
  }
  const fetchImplementation = options.fetchImplementation ?? fetch;
  const configuredTimeout = Number(process.env.BMKG_TIMEOUT_MS);
  const timeoutMs = Number.isFinite(configuredTimeout) && configuredTimeout > 0 ? configuredTimeout : 8_000;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const base = process.env.BMKG_WEATHER_BASE_URL || DEFAULT_BMKG_URL;
    const url = new URL(base);
    url.searchParams.set("adm4", adm4);
    const response = await fetchImplementation(url, {
      headers: { accept: "application/json", "user-agent": "DERAS-MVP/1.0" },
      signal: controller.signal,
      cache: "no-store",
    });
    if (!response.ok) throw new Error(`BMKG HTTP ${response.status}`);
    const forecast = selectNextThreeHourForecast(await response.json(), now);
    if (!forecast) throw new Error("Prakiraan BMKG 3 jam tidak tersedia.");
    const reading: WeatherReading = {
      adm4,
      condition: forecast.condition,
      rain_score: forecast.rain_score,
      temperature_c: forecast.temperature_c,
      humidity_percent: forecast.humidity_percent,
      observed_at: now.toISOString(),
      expires_at: new Date(now.getTime() + getWeatherCacheMs(options.cacheMinutes)).toISOString(),
      source: "bmkg",
      forecast_hours: 3,
    };
    if (cache.size >= MAX_CACHE_ENTRIES && !cache.has(adm4)) {
      const oldestKey = cache.keys().next().value;
      if (oldestKey !== undefined) cache.delete(oldestKey);
    }
    negativeCache.delete(adm4);
    cache.set(adm4, reading);
    return reading;
  } catch (error) {
    if (negativeCache.size >= MAX_CACHE_ENTRIES && !negativeCache.has(adm4)) {
      const oldestNeg = negativeCache.keys().next().value;
      if (oldestNeg !== undefined) negativeCache.delete(oldestNeg);
    }
    negativeCache.set(adm4, now.getTime() + NEGATIVE_CACHE_MS);
    console.warn("[DERAS weather] BMKG fetch fallback", {
      adm4,
      reason: error instanceof Error ? error.message : "unknown error",
    });
    return fallbackReading(adm4, now, cached, options.cacheMinutes);
  } finally {
    clearTimeout(timeout);
  }
}

export function clearWeatherCacheForTest(): void {
  cache.clear();
  negativeCache.clear();
}
