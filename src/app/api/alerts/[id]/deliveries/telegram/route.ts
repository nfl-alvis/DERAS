import { z } from "zod";
import { json, serverError } from "@/lib/api";
import { requireOfficer } from "@/lib/auth";
import { checkRateLimitAsync, clientKeyFromRequest, rateLimitResponse } from "@/lib/rate-limit";
import { getRepository } from "@/lib/repository";
import { deliverTelegramAlert } from "@/lib/telegram";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const idSchema = z.string().uuid();

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const auth = await requireOfficer(request, "mengirim ulang alert Telegram");
  if (!auth.ok) return auth.response;

  const rate = await checkRateLimitAsync("telegram-retry", clientKeyFromRequest(request), { max: 10, windowMs: 10 * 60_000 });
  if (!rate.allowed) {
    return rateLimitResponse(
      `Terlalu banyak percobaan pengiriman Telegram. Coba lagi dalam ${rate.retryAfterSeconds} detik.`,
      rate.retryAfterSeconds,
    );
  }

  const { id } = await context.params;
  if (!idSchema.safeParse(id).success) {
    return json({ error: "ID alert tidak valid." }, 400);
  }
  try {
    const repository = getRepository();
    const alert = await repository.getAlert(id);
    if (!alert) return json({ error: "Alert tidak ditemukan." }, 404);
    const outcome = await deliverTelegramAlert(repository, alert);
    if (outcome.status === "skipped") {
      return json({
        ok: true,
        status: "skipped",
        alert_id: id,
        reason: outcome.reason,
        simulated: alert.triggered_by === "simulasi",
      });
    }
    if (outcome.duplicate) {
      return json({ ok: true, status: outcome.status, alert_id: id, duplicate: true, message: "Pengiriman ke tujuan ini sudah diklaim atau berhasil; tidak ada pesan ganda." });
    }
    if (outcome.status === "failed") {
      return json({ ok: false, status: "failed", alert_id: id, error: outcome.error }, 502);
    }
    return json({ ok: true, status: outcome.status, alert_id: id, simulated: alert.triggered_by === "simulasi" });
  } catch (error) {
    return serverError(error);
  }
}
