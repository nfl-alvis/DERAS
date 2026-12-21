import { json, serverError } from "@/lib/api";
import { isProductionStrict, safeSecretEqual } from "@/lib/auth";
import { getRepository } from "@/lib/repository";
import { getCachedOperationalSettings } from "@/lib/settings-cache";
import { autoDeliverAfterMutation, captureTelegramAlertBaseline } from "@/lib/telegram";
import { getBmkgWeather } from "@/lib/weather";
import type { WeatherReading } from "@/types/deras";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function authorizeCronRequest(request: Request): { ok: true } | { ok: false; status: 401 | 503; error: string } {
  const cronSecret = process.env.CRON_SECRET?.trim();
  const adminKey = process.env.ADMIN_API_KEY?.trim();
  const officerKey = process.env.OFFICER_API_KEY?.trim();

  const authHeader = request.headers.get("authorization");
  const bearer = authHeader?.toLowerCase().startsWith("bearer ") ? authHeader.slice(7).trim() : "";
  const providedAdmin = request.headers.get("x-admin-key")?.trim() || "";
  const providedOfficer = request.headers.get("x-officer-key")?.trim() || "";

  if (cronSecret && bearer && safeSecretEqual(bearer, cronSecret)) return { ok: true };
  if (adminKey && providedAdmin && safeSecretEqual(providedAdmin, adminKey)) return { ok: true };
  if (officerKey && providedOfficer && safeSecretEqual(providedOfficer, officerKey)) return { ok: true };

  if (!cronSecret && !adminKey && !officerKey) {
    if (isProductionStrict()) {
      return {
        ok: false,
        status: 503,
        error: "CRON_SECRET belum dikonfigurasi pada server produksi.",
      };
    }
    return { ok: true };
  }

  return {
    ok: false,
    status: 401,
    error: "Kredensial cron tidak valid.",
  };
}

export async function GET(request: Request): Promise<Response> {
  const auth = authorizeCronRequest(request);
  if (!auth.ok) {
    return json({ error: auth.error }, auth.status);
  }

  try {
    const repository = getRepository();
    const [before, settings, alertBaseline] = await Promise.all([
      repository.snapshot(),
      getCachedOperationalSettings(repository),
      captureTelegramAlertBaseline(repository),
    ]);
    const codes = [...new Set(before.zones.map((zone) => zone.adm4_code))];
    const readings = await Promise.all(
      codes.map((code) => getBmkgWeather(code, { force: true, cacheMinutes: settings.weather_cache_minutes })),
    );

    let updatedZones = 0;
    let skippedFallback = 0;
    for (const reading of readings as WeatherReading[]) {
      // Never overwrite valid DB rain observations with cold-start fallback rain_score=1.
      if (reading.source === "fallback") {
        skippedFallback += 1;
        continue;
      }
      updatedZones += await repository.applyWeather(reading);
    }

    if (updatedZones > 0) {
      await autoDeliverAfterMutation(repository, alertBaseline, () => repository.listAlerts());
    }

    const sources = readings.reduce<Record<string, number>>((acc, item) => {
      acc[item.source] = (acc[item.source] ?? 0) + 1;
      return acc;
    }, {});

    return json({
      ok: true,
      adm4Count: codes.length,
      updatedZones,
      skippedFallback,
      sources,
      refreshed_at: new Date().toISOString(),
    });
  } catch (error) {
    return serverError(error);
  }
}
