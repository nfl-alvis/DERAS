import { json, serverError } from "@/lib/api";
import { checkRateLimitAsync, clientKeyFromRequest, rateLimitResponse } from "@/lib/rate-limit";
import { getCachedOperationalSettings } from "@/lib/settings-cache";
import { InputValidationError, parseAdm4 } from "@/lib/validation";
import { getBmkgWeather } from "@/lib/weather";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request): Promise<Response> {
  const rate = await checkRateLimitAsync("bmkg-read", clientKeyFromRequest(request), { max: 60, windowMs: 10 * 60_000 });
  if (!rate.allowed) {
    return rateLimitResponse(
      `Terlalu banyak permintaan prakiraan cuaca. Coba lagi dalam ${rate.retryAfterSeconds} detik.`,
      rate.retryAfterSeconds,
    );
  }
  try {
    const adm4 = parseAdm4(new URL(request.url).searchParams.get("adm4")) as string;
    const settings = await getCachedOperationalSettings();
    return json(await getBmkgWeather(adm4, { cacheMinutes: settings.weather_cache_minutes }));
  } catch (error) {
    if (error instanceof InputValidationError) return json({ error: error.message }, 400);
    return serverError(error);
  }
}
