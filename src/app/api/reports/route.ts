import { json, serverError } from "@/lib/api";
import { getRepository } from "@/lib/repository";
import { InputValidationError, validateReportForm } from "@/lib/validation";
import { responseMessage, verifyReportImage } from "@/lib/verification";
import { autoDeliverAfterMutation, captureTelegramAlertBaseline } from "@/lib/telegram";
import type { ReportResponse } from "@/types/deras";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(): Promise<Response> {
  try {
    return json(await getRepository().listReports());
  } catch (error) {
    return serverError(error);
  }
}

export async function POST(request: Request): Promise<Response> {
  try {
    const contentType = request.headers.get("content-type") || "";
    if (!contentType.toLowerCase().startsWith("multipart/form-data")) {
      return json({ error: "Gunakan multipart/form-data dengan foto, koordinat, dan deskripsi." }, 400);
    }
    const input = await validateReportForm(await request.formData());
    const result = await verifyReportImage(input.bytes, input.mime, input.description);
    const repository = getRepository();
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
