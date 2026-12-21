import { json } from "@/lib/api";
import { getAuthMode, lookupOfficerSession } from "@/lib/auth";
import { getRepository } from "@/lib/repository";
import type { OfficerSessionResponse } from "@/types/deras";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request): Promise<Response> {
  const authMode = getAuthMode();
  const [{ session }, officers] = await Promise.all([
    lookupOfficerSession(request),
    authMode === "supabase" ? Promise.resolve([]) : getRepository().listOfficers().catch(() => []),
  ]);
  const payload: OfficerSessionResponse = {
    authenticated: Boolean(session),
    session,
    authMode,
    keyRequired: Boolean(process.env.OFFICER_API_KEY?.trim()),
    hasLocalAccounts: officers.length > 0,
  };
  return json(payload);
}
