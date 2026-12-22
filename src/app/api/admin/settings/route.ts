import { z } from "zod";
import { json, serverError } from "@/lib/api";
import { requireAdmin } from "@/lib/auth";
import { getRepository } from "@/lib/repository";
import { invalidateOperationalSettingsCache } from "@/lib/settings-cache";
import { autoDeliverAfterMutation, captureTelegramAlertBaseline } from "@/lib/telegram";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const settingsSchema = z.object({
  default_zone_radius_meters: z.number().int().min(100).max(5000).optional(),
  waspada_threshold: z.number().int().min(2).max(10).optional(),
  siaga_threshold: z.number().int().min(3).max(20).optional(),
  weather_cache_minutes: z.number().int().min(1).max(180).optional(),
  report_rate_limit_max: z.number().int().min(1).max(300).optional(),
  public_redact_reporter: z.boolean().optional(),
}).refine((data) => Object.keys(data).length > 0, {
  message: "Sertakan minimal satu pengaturan yang diperbarui.",
}).refine(
  (data) =>
    data.waspada_threshold === undefined ||
    data.siaga_threshold === undefined ||
    data.siaga_threshold > data.waspada_threshold,
  { message: "Ambang SIAGA harus lebih tinggi dari ambang WASPADA." },
);

export async function GET(request: Request): Promise<Response> {
  const auth = await requireAdmin(request, "melihat pengaturan operasional");
  if (!auth.ok) return auth.response;

  try {
    return json(await getRepository().getSettings());
  } catch (error) {
    return serverError(error);
  }
}

export async function PATCH(request: Request): Promise<Response> {
  const auth = await requireAdmin(request, "mengubah pengaturan operasional");
  if (!auth.ok) return auth.response;

  try {
    const parsed = settingsSchema.safeParse(await request.json());
    if (!parsed.success) {
      return json({ error: parsed.error.issues[0]?.message ?? "Pengaturan tidak valid." }, 400);
    }
    const repo = getRepository();
    const alertBaseline = await captureTelegramAlertBaseline(repo);
    const updated = await repo.updateSettings(parsed.data);
    invalidateOperationalSettingsCache();
    if (parsed.data.waspada_threshold !== undefined || parsed.data.siaga_threshold !== undefined) {
      await autoDeliverAfterMutation(repo, alertBaseline, () => repo.listAlerts());
    }
    await repo.appendAuditLog({
      actor_id: auth.session.sub,
      actor_name: auth.session.name,
      action: "settings.update",
      target_type: "settings",
      target_id: "global",
      summary: `Memperbarui pengaturan: ${Object.keys(parsed.data).join(", ")}.`,
    });
    return json({ ok: true, settings: updated, message: "Pengaturan operasional disimpan." });
  } catch (error) {
    if (error instanceof SyntaxError) return json({ error: "Body JSON tidak valid." }, 400);
    if (error instanceof Error && error.message.startsWith("INVALID_THRESHOLDS:")) {
      return json({ error: error.message.replace("INVALID_THRESHOLDS:", "") }, 400);
    }
    return serverError(error);
  }
}
