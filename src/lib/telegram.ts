import type { Alert } from "@/types/deras";
import type { DerasRepository } from "@/lib/repository/types";

export interface TelegramDeliveryOutcome {
  status: "sent" | "pending" | "failed" | "skipped";
  duplicate?: boolean;
  error?: string;
  reason?: string;
}

export function telegramConfigured(): boolean {
  return Boolean(process.env.TELEGRAM_BOT_TOKEN?.trim() && process.env.TELEGRAM_CHAT_ID?.trim());
}

/** Capture only when configured; a failed baseline disables delivery for that mutation. */
export function captureTelegramAlertBaseline(repository: DerasRepository): Promise<Alert[] | null> {
  if (!telegramConfigured()) return Promise.resolve([]);
  return repository.listAlerts().catch((error) => {
    console.error("DERAS automatic Telegram baseline failed; delivery skipped", error);
    return null;
  });
}

/** Shared by manual endpoint and automatic SIAGA delivery; claims prevent duplicate sends. */
export async function deliverTelegramAlert(
  repository: DerasRepository,
  alert: Alert,
  fetchImplementation: typeof fetch = fetch,
): Promise<TelegramDeliveryOutcome> {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  const target = process.env.TELEGRAM_CHAT_ID?.trim();
  if (!token || !target) {
    return {
      status: "skipped",
      reason: "Pengiriman Telegram dilewati karena TELEGRAM_BOT_TOKEN atau TELEGRAM_CHAT_ID belum dikonfigurasi.",
    };
  }
  const claim = await repository.claimTelegramDelivery(alert.id, target);
  if (!claim.claimed) return { status: claim.delivery.status, duplicate: true };

  const simulationLabel = alert.triggered_by === "simulasi"
    ? "[SIMULASI DEMO: BUKAN KEADAAN DARURAT AKTUAL]\n"
    : "[DERAS]\n";
  const zone = alert.zone_name ? `Zona: ${alert.zone_name}\n` : "";
  const fullText = `${simulationLabel}${alert.title}\n${zone}${alert.message}`.slice(0, 4096);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10_000);
  try {
    const response = await fetchImplementation(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        chat_id: target,
        text: fullText,
        disable_web_page_preview: true,
      }),
      signal: controller.signal,
    });
    const payload = await response.json() as { ok?: boolean; description?: string };
    if (!response.ok || payload.ok === false) throw new Error(payload.description || `Telegram HTTP ${response.status}`);
    await repository.finishTelegramDelivery(alert.id, target, "sent", undefined, claim.delivery.attempt_count);
    return { status: "sent" };
  } catch (error) {
    const message = error instanceof Error && error.name === "AbortError"
      ? "Batas waktu Telegram terlampaui."
      : error instanceof Error ? error.message : "Pengiriman Telegram gagal.";
    await repository.finishTelegramDelivery(alert.id, target, "failed", message, claim.delivery.attempt_count);
    return { status: "failed", error: message };
  } finally {
    clearTimeout(timeout);
  }
}

/** Only unseen SIAGA alert IDs are eligible; existing/reset transitions never send. */
export async function autoDeliverNewSiagaAlerts(
  repository: DerasRepository,
  before: Alert[],
  after: Alert[],
  fetchImplementation: typeof fetch = fetch,
): Promise<TelegramDeliveryOutcome[]> {
  if (!telegramConfigured()) return [];
  const previousIds = new Set(before.map((alert) => alert.id));
  const newAlerts = after.filter((alert) => alert.severity === "siaga" && !previousIds.has(alert.id));
  const outcomes: TelegramDeliveryOutcome[] = [];
  for (let i = 0; i < newAlerts.length; i += 4) {
    const batch = newAlerts.slice(i, i + 4);
    const settled = await Promise.all(
      batch.map(async (alert) => {
        try {
          return await deliverTelegramAlert(repository, alert, fetchImplementation);
        } catch (error) {
          console.error(`DERAS automatic Telegram delivery failed for alert ${alert.id}`, error);
          return { status: "failed" as const, error: error instanceof Error ? error.message : "Pengiriman Telegram gagal." };
        }
      }),
    );
    outcomes.push(...settled);
  }
  return outcomes;
}

/** Runs after the primary mutation and absorbs every auxiliary failure. */
export async function autoDeliverAfterMutation(
  repository: DerasRepository,
  baseline: Alert[] | null,
  loadAfterAlerts: () => Promise<Alert[]>,
  fetchImplementation: typeof fetch = fetch,
): Promise<TelegramDeliveryOutcome[]> {
  if (!telegramConfigured()) return [];
  try {
    if (!baseline) return [];
    const after = await loadAfterAlerts();
    return await autoDeliverNewSiagaAlerts(repository, baseline, after, fetchImplementation);
  } catch (error) {
    console.error("DERAS automatic Telegram post-mutation delivery skipped", error);
    return [];
  }
}
