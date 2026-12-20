import { json, serverError } from "@/lib/api";
import { requireOfficer } from "@/lib/auth";
import { getRepository } from "@/lib/repository";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request): Promise<Response> {
  const auth = await requireOfficer(request, "membuka antrean tinjauan laporan");
  if (!auth.ok) return auth.response;

  try {
    return json(await getRepository().listReviewReports());
  } catch (error) {
    return serverError(error);
  }
}
