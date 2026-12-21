import { json, serverError } from "@/lib/api";
import { lookupOfficerSession } from "@/lib/auth";
import { projectReportsForViewer } from "@/lib/privacy";
import { checkReportRateLimitAsync, clientKeyFromRequest, rateLimitResponse } from "@/lib/rate-limit";
import { getRepository } from "@/lib/repository";
import { getCachedOperationalSettings } from "@/lib/settings-cache";
import { InputValidationError, validateReportForm } from "@/lib/validation";
import { responseMessage, verifyReportImage } from "@/lib/verification";
import { autoDeliverAfterMutation, captureTelegramAlertBaseline } from "@/lib/telegram";
import type { ReportResponse } from "@/types/deras";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request): Promise<Response> {
  try {
    const repository = getRepository();
    const [{ session }, reports, settings] = await Promise.all([
      lookupOfficerSession(request),
      repository.listReports(),
      getCachedOperationalSettings(repository),
    ]);
    return json(projectReportsForViewer(reports, Boolean(session) || !settings.public_redact_reporter));
  } catch (error) {
    return serverError(error);
  }
}

export async function POST(request: Request): Promise<Response> {
  try {
    const repository = getRepository();
    const settings = await getCachedOperationalSettings(repository);
    const rate = await checkReportRateLimitAsync(clientKeyFromRequest(request), {
      max: settings.report_rate_limit_max,
    });
    if (!rate.allowed) {
      return rateLimitResponse(
        `Terlalu banyak percobaan pengiriman laporan. Silakan coba lagi dalam ${rate.retryAfterSeconds} detik.`,
        rate.retryAfterSeconds,
      );
    }

    const contentType = request.headers.get("content-type") || "";
    if (!contentType.toLowerCase().startsWith("multipart/form-data")) {
      return json({ error: "Gunakan multipart/form-data dengan foto, koordinat, dan deskripsi." }, 400);
    }
    const contentLength = Number(request.headers.get("content-length") || 0);
    if (Number.isFinite(contentLength) && contentLength > 5 * 1024 * 1024) {
      return json({ error: "Ukuran permintaan melebihi batas unggahan (foto maks. 4 MB)." }, 413);
    }
    const input = await validateReportForm(await request.formData());
    const result = await verifyReportImage(input.bytes, input.mime, input.description);

    if (result.verificationStatus === "verified" || result.verificationStatus === "review_required") {
      const duplicate = await repository.findNearbyDuplicate(
        input.lat,
        input.lng,
        result.verification.issue_type,
      );
      if (duplicate) {
        return json(
          {
            error: "Laporan serupa di lokasi ini sudah tercatat dalam 10 menit terakhir. Pantau statusnya di peta Radar.",
            duplicateId: duplicate.id,
          },
          409,
        );
      }
    }

    const alertBaseline = await captureTelegramAlertBaseline(repository);
    const report = await repository.createReport({
      ...input,
      verification: result.verification,
      verificationStatus: result.verificationStatus,
      verificationMode: result.verificationMode,
      aiModel: result.model,
    });
    await autoDeliverAfterMutation(repository, alertBaseline, () => repository.listAlerts());
    const response: ReportResponse = {
      ok: result.verificationStatus === "verified",
      report,
      verification: result.verification,
      verification_mode: result.verificationMode,
      message: responseMessage(result),
    };
    const status = result.verificationStatus === "verified" ? 201 : result.verificationStatus === "review_required" ? 202 : 200;
    return json(response, status);
  } catch (error) {
    if (error instanceof InputValidationError) return json({ error: error.message, field: error.field }, 400);
    if (error instanceof TypeError && /form|multipart/i.test(error.message)) {
      return json({ error: "Form multipart tidak dapat dibaca." }, 400);
    }
    return serverError(error);
  }
}
