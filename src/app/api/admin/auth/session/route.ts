import { json } from "@/lib/api";
import { getAuthMode, lookupAdminSession } from "@/lib/auth";
import type { OfficerSessionResponse } from "@/types/deras";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request): Promise<Response> {
  const { session } = await lookupAdminSession(request);
  const payload: OfficerSessionResponse = {
    authenticated: Boolean(session),
    session,
    authMode: getAuthMode(),
    keyRequired: Boolean(process.env.ADMIN_API_KEY?.trim()),
  };
  return json(payload);
}
