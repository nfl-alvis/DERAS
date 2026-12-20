import { json, serverError } from "@/lib/api";
import { getRepository } from "@/lib/repository";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(): Promise<Response> {
  try {
    return json(await getRepository().listAlerts());
  } catch (error) {
    return serverError(error);
  }
}
