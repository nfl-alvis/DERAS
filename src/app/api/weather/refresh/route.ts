import { json, serverError } from "@/lib/api";
import { requireOfficer } from "@/lib/auth";
import { checkRateLimitAsync, clientKeyFromRequest, rateLimitResponse } from "@/lib/rate-limit";
import { getRepository } from "@/lib/repository";
import { getCachedOperationalSettings } from "@/lib/settings-cache";
import { autoDeliverAfterMutation, captureTelegramAlertBaseline } from "@/lib/telegram";
import { InputValidationError, parseAdm4 } from "@/lib/validation";
import { getBmkgWeather } from "@/lib/weather";
import type { WeatherReading } from "@/types/deras";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  const auth = await requireOfficer(request, "memperbarui prakiraan cuaca BMKG");
  if (!auth.ok) return auth.response;

  const rate = await checkRateLimitAsync("weather-refresh", clientKeyFromRequest(request), { max: 12, windowMs: 10 * 60_000 });
  if (!rate.allowed) {
    return rateLimitResponse(
      `Terlalu sering memperbarui cuaca BMKG. Coba lagi dalam ${rate.retryAfterSeconds} detik.`,
      rate.retryAfterSeconds,
    );
  }

  try {
    const text = await request.text();
    const body = (text ? JSON.parse(text) : {}) as { adm4?: unknown };
    if (body === null || typeof body !== "object" || Array.isArray(body)) {
      return json({ error: "Body harus berupa objek JSON." }, 400);
    }
    const adm4 = parseAdm4(body.adm4, false);
    const repository = getRepository();
    const [before, settings, alertBaseline] = await Promise.all([
      repository.snapshot(),
      getCachedOperationalSettings(repository),
      captureTelegramAlertBaseline(repository),
    ]);
    const codes = adm4 ? [adm4] : [...new Set(before.zones.map((zone) => zone.adm4_code))];
    const readings = await Promise.all(
      codes.map((code) => getBmkgWeather(code, { force: true, cacheMinutes: settings.weather_cache_minutes })),
    );
    let updatedZones = 0;
    for (const reading of readings as WeatherReading[]) {
      if (reading.source === "fallback") continue;
      updatedZones += await repository.applyWeather(reading);
    }
    if (updatedZones > 0) {
      await autoDeliverAfterMutation(repository, alertBaseline, () => repository.listAlerts());
    }
    return json({ ok: true, readings, updatedZones, snapshot: await repository.snapshot() });
  } catch (error) {
    if (error instanceof SyntaxError) return json({ error: "Body JSON tidak valid." }, 400);
    if (error instanceof InputValidationError) return json({ error: error.message }, 400);
    return serverError(error);
  }
}
