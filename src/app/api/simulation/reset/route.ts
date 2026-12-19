import { json, requireDemoKey, serverDynamic, serverError, serverRuntime } from "@/lib/api";
import { getRepository } from "@/lib/repository";
import type { SimulationResponse } from "@/types/deras";

export const runtime = serverRuntime;
export const dynamic = serverDynamic;

export async function POST(request: Request): Promise<Response> {
  const unauthorized = requireDemoKey(request);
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
