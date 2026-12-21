import { json, serverError } from "@/lib/api";
import { requireDemoOrOfficer } from "@/lib/auth";
import { checkRateLimitAsync, clientKeyFromRequest, rateLimitResponse } from "@/lib/rate-limit";
import { getRepository } from "@/lib/repository";
import { autoDeliverAfterMutation, captureTelegramAlertBaseline } from "@/lib/telegram";
import type { SimulationRequest, SimulationResponse } from "@/types/deras";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function validZoneIds(value: unknown): value is string[] | undefined {
  return value === undefined || (Array.isArray(value) && value.every((id) => typeof id === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)));
}

export async function POST(request: Request): Promise<Response> {
  const rate = await checkRateLimitAsync("simulation", clientKeyFromRequest(request), { max: 20, windowMs: 10 * 60_000 });
  if (!rate.allowed) {
    return rateLimitResponse(`Terlalu sering menjalankan simulasi. Coba lagi dalam ${rate.retryAfterSeconds} detik.`, rate.retryAfterSeconds);
  }
  const unauthorized = await requireDemoOrOfficer(request);
  if (unauthorized) return unauthorized;
  try {
    const raw = (await request.json()) as unknown;
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      return json({ error: "Body harus berupa objek JSON." }, 400);
    }
    const body = raw as Partial<SimulationRequest>;
    if (typeof body.enabled !== "boolean" || !validZoneIds(body.zoneIds) || (body.zoneIds && body.zoneIds.length > 100)) {
      return json({ error: "Body harus berisi enabled boolean dan zoneIds berupa UUID opsional (maks. 100)." }, 400);
    }
    const repository = getRepository();
    const alertBaseline = await captureTelegramAlertBaseline(repository);
    const result = await repository.setSimulation(body.enabled, body.zoneIds);
    const snapshot = await repository.snapshot();
    if (body.enabled) {
      await autoDeliverAfterMutation(repository, alertBaseline, async () => snapshot.alerts);
    }
    const response: SimulationResponse = {
      ok: true,
      snapshot,
      alertsTriggered: result.alertsTriggered,
      message: body.enabled
        ? `Simulasi hujan ekstrem aktif pada ${result.affectedZones} zona yang memiliki laporan terverifikasi. Observasi BMKG asli tetap tersimpan.`
        : `Simulasi direset pada ${result.affectedZones} zona; kondisi observasi asli digunakan kembali.`,
    };
    return json(response);
  } catch (error) {
    if (error instanceof SyntaxError) return json({ error: "Body JSON tidak valid." }, 400);
    return serverError(error);
  }
}
