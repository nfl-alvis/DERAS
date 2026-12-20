import { z } from "zod";
import { json, serverError } from "@/lib/api";
import { requireOfficer } from "@/lib/auth";
import { getRepository } from "@/lib/repository";
import type { UpdateReportStatusResponse } from "@/types/deras";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const idSchema = z.string().uuid();
const bodySchema = z.object({
  status: z.enum(["aktif", "ditangani", "selesai"]).optional(),
  moderation: z.enum(["approve", "reject"]).optional(),
  issue_type: z.enum(["drainase_tersumbat", "genangan", "sungai_meluap"]).optional(),
  severity: z.enum(["ringan", "sedang", "parah"]).optional(),
  note: z.string().trim().max(240).optional(),
}).refine((data) => Boolean(data.status) !== Boolean(data.moderation), {
  message: "Sertakan salah satu dari status atau moderation.",
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const auth = await requireOfficer(request, "mengubah status laporan");
  if (!auth.ok) return auth.response;

  try {
    const { id } = await context.params;
    if (!idSchema.safeParse(id).success) {
      return json({ error: "ID laporan tidak valid." }, 400);
    }

    const parsed = bodySchema.safeParse(await request.json());
    if (!parsed.success) {
      return json({ error: parsed.error.issues[0]?.message ?? "Payload pembaruan laporan tidak valid." }, 400);
    }

    const repository = getRepository();
    const actor = auth.session.name;

    if (parsed.data.moderation) {
      const report = await repository.moderateReport(id, {
        action: parsed.data.moderation,
        actor,
        note: parsed.data.note,
        issue_type: parsed.data.issue_type,
        severity: parsed.data.severity,
      });
      if (!report) {
        return json({ error: "Laporan yang menunggu tinjauan tidak ditemukan." }, 404);
      }
      const snapshot = await repository.snapshot();
      const response: UpdateReportStatusResponse = {
        ok: true,
        report,
        snapshot,
        message:
          parsed.data.moderation === "approve"
            ? "Laporan disetujui dan masuk ke perhitungan risiko."
            : "Laporan ditolak dari peta publik.",
      };
      return json(response);
    }

    const nextStatus = parsed.data.status!;
    const report = await repository.updateReportStatus(id, nextStatus, parsed.data.note, actor);
    if (!report) {
      return json({ error: "Laporan terverifikasi tidak ditemukan." }, 404);
    }

    const snapshot = await repository.snapshot();
    const labels = {
      aktif: "aktif kembali",
      ditangani: "sedang ditangani",
      selesai: "selesai ditangani",
    } as const;
    const response: UpdateReportStatusResponse = {
      ok: true,
      report,
      snapshot,
      message: `Status laporan diperbarui menjadi ${labels[nextStatus]}. Skor risiko zona ikut dihitung ulang.`,
    };
    return json(response);
  } catch (error) {
    if (error instanceof SyntaxError) return json({ error: "Body JSON tidak valid." }, 400);
    return serverError(error);
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const auth = await requireOfficer(request, "menghapus laporan");
  if (!auth.ok) return auth.response;

  try {
    const { id } = await context.params;
    if (!idSchema.safeParse(id).success) {
      return json({ error: "ID laporan tidak valid." }, 400);
    }
    const repository = getRepository();
    const deleted = await repository.deleteReport(id);
    if (!deleted) return json({ error: "Laporan tidak ditemukan." }, 404);
    return json({ ok: true, deletedId: id, snapshot: await repository.snapshot(), message: "Laporan dihapus dan skor risiko diperbarui." });
  } catch (error) {
    return serverError(error);
  }
}
