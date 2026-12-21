import { z } from "zod";
import { json, serverError } from "@/lib/api";
import { requireOfficer } from "@/lib/auth";
import { getRepository } from "@/lib/repository";
import { autoDeliverAfterMutation, captureTelegramAlertBaseline } from "@/lib/telegram";
import type { CreateZoneResponse } from "@/types/deras";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const zoneSchema = z.object({
  name: z.string().trim().min(2).max(80),
  district: z.string().trim().min(2).max(80),
  city: z.string().trim().min(2).max(80).default("Kota Malang"),
  adm4_code: z.string().trim().regex(/^\d{2}\.\d{2}\.\d{2}\.\d{4}$/, "Kode ADM4 harus berformat XX.XX.XX.XXXX"),
  lat: z.number().finite().min(-11).max(6),
  lng: z.number().finite().min(95).max(141),
  radius_meters: z.number().int().min(100).max(5000).optional(),
});

export async function GET(): Promise<Response> {
  try {
    return json(await getRepository().listZones());
  } catch (error) {
    return serverError(error);
  }
}

export async function POST(request: Request): Promise<Response> {
  const auth = await requireOfficer(request, "menambahkan zona pemantauan");
  if (!auth.ok) return auth.response;

  try {
    const parsed = zoneSchema.safeParse(await request.json());
    if (!parsed.success) {
      return json({ error: parsed.error.issues[0]?.message ?? "Data zona tidak valid." }, 400);
    }

    const repository = getRepository();
    const alertBaseline = await captureTelegramAlertBaseline(repository);
    const zone = await repository.createZone(parsed.data);
    await repository.appendAuditLog({
      actor_id: auth.session.sub,
      actor_name: auth.session.name,
      action: "zone.create",
      target_type: "zone",
      target_id: zone.id,
      summary: `Menambahkan zona ${zone.name} (${zone.adm4_code}).`,
    });
    const snapshot = await repository.snapshot();
    await autoDeliverAfterMutation(repository, alertBaseline, async () => snapshot.alerts);
    const response: CreateZoneResponse = {
      ok: true,
      zone,
      snapshot,
      message: `Zona ${zone.name} (${zone.adm4_code}) ditambahkan ke pemantauan.`,
    };
    return json(response, 201);
  } catch (error) {
    if (error instanceof SyntaxError) return json({ error: "Body JSON tidak valid." }, 400);
    if (error instanceof Error && error.message.startsWith("DUPLICATE_ADM4:")) {
      return json({ error: "Kode ADM4 tersebut sudah terdaftar pada zona lain." }, 409);
    }
    return serverError(error);
  }
}
