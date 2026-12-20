import { json, serverError } from "@/lib/api";
import { lookupOfficerSession } from "@/lib/auth";
import { projectReportsForViewer } from "@/lib/privacy";
import { getRepository } from "@/lib/repository";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request): Promise<Response> {
  try {
    const [{ session }, snapshot] = await Promise.all([
      lookupOfficerSession(request),
      getRepository().snapshot(),
    ]);
    return json({
      ...snapshot,
      reports: projectReportsForViewer(snapshot.reports, Boolean(session)),
    });
  } catch (error) {
    return serverError(error);
  }
}
