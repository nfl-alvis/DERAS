import { z } from "zod";
import { json, serverError } from "@/lib/api";
import { requireAdmin, requireOfficer } from "@/lib/auth";
import { getRepository } from "@/lib/repository";
import { autoDeliverAfterMutation, captureTelegramAlertBaseline } from "@/lib/telegram";
import type { CreateZoneResponse, DeleteZoneResponse } from "@/types/deras";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const idSchema = z.string().uuid();
const updateZoneSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  district: z.string().trim().min(2).max(80).optional(),
  city: z.string().trim().min(2).max(80).optional(),
  adm4_code: z.string().trim().regex(/^\d{2}\.\d{2}\.\d{2}\.\d{4}$/, "Kode ADM4 harus berformat XX.XX.XX.XXXX").optional(),
  lat: z.number().finite().min(-11).max(6).optional(),
  lng: z.number().finite().min(95).max(141).optional(),
  radius_meters: z.number().int().min(100).max(5000).optional(),
}).refine((data) => Object.keys(data).length > 0, {
  message: "Sertakan minimal satu kolom yang diperbarui.",
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const auth = await requireOfficer(request, "memperbarui zona pemantauan");
  if (!auth.ok) return auth.response;

  try {
    const { id } = await context.params;
    if (!idSchema.safeParse(id).success) return json({ error: "ID zona tidak valid." }, 400);
    const parsed = updateZoneSchema.safeParse(await request.json());
    if (!parsed.success) {
      return json({ error: parsed.error.issues[0]?.message ?? "Data pembaruan zona tidak valid." }, 400);
    }
    const repository = getRepository();
    const alertBaseline = await captureTelegramAlertBaseline(repository);
    const zone = await repository.updateZone(id, parsed.data);
    if (!zone) return json({ error: "Zona tidak ditemukan." }, 404);
    const snapshot = await repository.snapshot();
    await autoDeliverAfterMutation(repository, alertBaseline, async () => snapshot.alerts);
    await repository.appendAuditLog({
      actor_id: auth.session.sub,
      actor_name: auth.session.name,
      action: "zone.update",
      target_type: "zone",
      target_id: zone.id,
      summary: `Memperbarui zona ${zone.name} (${Object.keys(parsed.data).join(", ")}).`,
    });
    const response: CreateZoneResponse = {
      ok: true,
      zone,
      snapshot,
      message: `Zona ${zone.name} diperbarui.`,
    };
    return json(response);
  } catch (error) {
    if (error instanceof SyntaxError) return json({ error: "Body JSON tidak valid." }, 400);
    if (error instanceof Error && error.message.startsWith("DUPLICATE_ADM4:")) {
      return json({ error: "Kode ADM4 tersebut sudah digunakan zona lain." }, 409);
    }
    return serverError(error);
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const auth = await requireAdmin(request, "menghapus zona pemantauan");
  if (!auth.ok) return auth.response;

  try {
    const { id } = await context.params;
    if (!idSchema.safeParse(id).success) return json({ error: "ID zona tidak valid." }, 400);
    const repository = getRepository();
    const deleted = await repository.deleteZone(id);
    if (!deleted) return json({ error: "Zona tidak ditemukan." }, 404);
    await repository.appendAuditLog({
      actor_id: auth.session.sub,
      actor_name: auth.session.name,
      action: "zone.delete",
      target_type: "zone",
      target_id: id,
      summary: `Menghapus zona (${id.slice(0, 8)}).`,
    });
    const response: DeleteZoneResponse = {
      ok: true,
      deletedId: id,
      snapshot: await repository.snapshot(),
      message: "Zona dihapus dari pemantauan.",
    };
    return json(response);
  } catch (error) {
    return serverError(error);
  }
}
