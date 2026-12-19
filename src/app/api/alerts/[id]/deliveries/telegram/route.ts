import { json, serverError } from "@/lib/api";
import { getRepository } from "@/lib/repository";
import { deliverTelegramAlert } from "@/lib/telegram";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const { id } = await context.params;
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
