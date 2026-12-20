import { json, serverError } from "@/lib/api";
import { requireDemoOrOfficer } from "@/lib/auth";
import { getRepository } from "@/lib/repository";
import type { SimulationResponse } from "@/types/deras";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  const unauthorized = await requireDemoOrOfficer(request);
  if (unauthorized) return unauthorized;
  try {
    const repository = getRepository();
    const result = await repository.setSimulation(false);
    const response: SimulationResponse = {
      ok: true,
      snapshot: await repository.snapshot(),
      alertsTriggered: result.alertsTriggered,
      message: `Simulasi direset pada ${result.affectedZones} zona. Seluruh observasi awal tetap utuh.`,
    };
    return json(response);
  } catch (error) {
    return serverError(error);
  }
}
