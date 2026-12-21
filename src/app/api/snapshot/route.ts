import { json, serverError } from "@/lib/api";
import { lookupOfficerSession } from "@/lib/auth";
import { projectReportsForViewer } from "@/lib/privacy";
import { getRepository } from "@/lib/repository";
import { getCachedOperationalSettings } from "@/lib/settings-cache";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request): Promise<Response> {
  try {
    const repository = getRepository();
    const [{ session }, snapshot, settings] = await Promise.all([
      lookupOfficerSession(request),
      repository.snapshot(),
      getCachedOperationalSettings(repository),
    ]);
    return json({
      ...snapshot,
      thresholds: snapshot.thresholds ?? {
        waspada: settings.waspada_threshold,
        siaga: settings.siaga_threshold,
      },
      reports: projectReportsForViewer(snapshot.reports, Boolean(session) || !settings.public_redact_reporter),
    });
  } catch (error) {
    return serverError(error);
  }
}
