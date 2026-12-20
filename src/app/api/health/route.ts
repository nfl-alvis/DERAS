import { json } from "@/lib/api";
import { getAuthMode } from "@/lib/auth";
import { getRepository } from "@/lib/repository";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(): Promise<Response> {
  const repository = getRepository();
  return json({
    ok: true,
    mode: repository.mode,
    authMode: getAuthMode(),
    uptimeSeconds: Math.round(process.uptime()),
    timestamp: new Date().toISOString(),
  });
}
