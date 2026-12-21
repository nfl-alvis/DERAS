import { DEFAULT_OPERATIONAL_SETTINGS } from "@/lib/demo-data";
import { getRepository } from "@/lib/repository";
import type { DerasRepository } from "@/lib/repository/types";
import type { OperationalSettings } from "@/types/deras";

const SETTINGS_CACHE_TTL_MS = 30_000;

interface CacheEntry {
  value: OperationalSettings;
  expiresAt: number;
  mode: DerasRepository["mode"];
}

let cached: CacheEntry | null = null;

/**
 * Returns live operational settings with a short in-memory TTL so public routes
 * honor admin changes promptly without adding a DB query to every request.
 */
export async function getCachedOperationalSettings(
  repository: DerasRepository = getRepository(),
): Promise<OperationalSettings> {
  const now = Date.now();
  if (cached && cached.mode === repository.mode && cached.expiresAt > now) {
    return cached.value;
  }
  try {
    const value = await repository.getSettings();
    cached = { value, expiresAt: now + SETTINGS_CACHE_TTL_MS, mode: repository.mode };
    return value;
  } catch {
    return { ...DEFAULT_OPERATIONAL_SETTINGS };
  }
}

export function invalidateOperationalSettingsCache(): void {
  cached = null;
}
