import { json, serverDynamic, serverError, serverRuntime } from "@/lib/api";
import { getRepository } from "@/lib/repository";
import { InputValidationError, parseAdm4 } from "@/lib/validation";
import { getBmkgWeather } from "@/lib/weather";
import type { WeatherReading } from "@/types/deras";

export const runtime = serverRuntime;
export const dynamic = serverDynamic;

export async function POST(request: Request): Promise<Response> {
  try {
    const text = await request.text();
    const body = (text ? JSON.parse(text) : {}) as { adm4?: unknown };
    if (body === null || typeof body !== "object" || Array.isArray(body)) return json({ error: "Body harus berupa objek JSON." }, 400);
    const adm4 = parseAdm4(body.adm4, false);
    const repository = getRepository();
    const before = await repository.snapshot();
    const codes = adm4 ? [adm4] : [...new Set(before.zones.map((zone) => zone.adm4_code))];
    const readings: WeatherReading[] = [];
    let updatedZones = 0;
    for (const code of codes) {
      const reading = await getBmkgWeather(code, { force: true });
      readings.push(reading);
      updatedZones += await repository.applyWeather(reading);
    }
    return json({ ok: true, readings, updatedZones, snapshot: await repository.snapshot() });
  } catch (error) {
    if (error instanceof SyntaxError) return json({ error: "Body JSON tidak valid." }, 400);
    if (error instanceof InputValidationError) return json({ error: error.message }, 400);
    return serverError(error);
  }
}
