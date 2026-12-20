import { json } from "@/lib/api";
import { getAuthMode, lookupOfficerSession } from "@/lib/auth";
import type { OfficerSessionResponse } from "@/types/deras";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request): Promise<Response> {
  const { session } = await lookupOfficerSession(request);
  const authMode = getAuthMode();
  const payload: OfficerSessionResponse = {
    authenticated: Boolean(session),
    session,
    authMode,
    keyRequired: Boolean(process.env.OFFICER_API_KEY?.trim()),
  };
  return json(payload);
}
