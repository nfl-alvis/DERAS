import { json, serverDynamic, serverError, serverRuntime } from "@/lib/api";
import { getRepository } from "@/lib/repository";

export const runtime = serverRuntime;
export const dynamic = serverDynamic;

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  const target = process.env.TELEGRAM_CHAT_ID?.trim();
  const { id } = await context.params;
  try {
    const repository = getRepository();
    const alert = await repository.getAlert(id);
    if (!alert) return json({ error: "Alert tidak ditemukan." }, 404);
    if (!token || !target) {
      return json({
        ok: true,
        status: "skipped",
        alert_id: id,
        reason: "Pengiriman Telegram dilewati karena TELEGRAM_BOT_TOKEN atau TELEGRAM_CHAT_ID belum dikonfigurasi.",
        simulated: alert.triggered_by === "simulasi",
      });
    }
    const claim = await repository.claimTelegramDelivery(id, target);
    if (!claim.claimed) {
      return json({ ok: true, status: claim.delivery.status, alert_id: id, duplicate: true, message: "Pengiriman ke tujuan ini sudah diklaim atau berhasil; tidak ada pesan ganda." });
    }
    const simulationLabel = alert.triggered_by === "simulasi"
      ? "[SIMULASI DEMO — BUKAN KEADAAN DARURAT AKTUAL]\n"
      : "[DERAS]\n";
    const zone = alert.zone_name ? `Zona: ${alert.zone_name}\n` : "";
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10_000);
    try {
      const response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ chat_id: target, text: `${simulationLabel}${alert.title}\n${zone}${alert.message}`, disable_web_page_preview: true }),
        signal: controller.signal,
      });
      const payload = await response.json() as { description?: string };
      if (!response.ok) throw new Error(payload.description || `Telegram HTTP ${response.status}`);
      await repository.finishTelegramDelivery(id, target, "sent");
      return json({ ok: true, status: "sent", alert_id: id, simulated: alert.triggered_by === "simulasi" });
    } catch (error) {
      const message = error instanceof Error && error.name === "AbortError" ? "Batas waktu Telegram terlampaui." : error instanceof Error ? error.message : "Pengiriman Telegram gagal.";
      await repository.finishTelegramDelivery(id, target, "failed", message);
      return json({ ok: false, status: "failed", alert_id: id, error: message }, 502);
    } finally {
      clearTimeout(timeout);
    }
  } catch (error) {
    return serverError(error);
  }
}
