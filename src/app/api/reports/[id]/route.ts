import { z } from "zod";
import { json, PayloadTooLargeError, readBoundedFormData, serverError } from "@/lib/api";
import { requireAdmin, requireOfficer } from "@/lib/auth";
import { getRepository } from "@/lib/repository";
import type { ProofImageInput } from "@/lib/repository/types";
import { autoDeliverAfterMutation, captureTelegramAlertBaseline } from "@/lib/telegram";
import { InputValidationError, MAX_REPORT_IMAGE_BYTES, validateImage } from "@/lib/validation";
import type { UpdateReportStatusResponse } from "@/types/deras";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const idSchema = z.string().uuid();
const statusEnum = z.enum(["aktif", "ditangani", "selesai"]);
const bodySchema = z.object({
  status: statusEnum.optional(),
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

    const contentType = (request.headers.get("content-type") || "").toLowerCase();
    const repository = getRepository();
    const actor = auth.session.name;
    const alertBaseline = await captureTelegramAlertBaseline(repository);

    if (contentType.startsWith("multipart/form-data")) {
      const formData = await readBoundedFormData(request, 5 * 1024 * 1024);
      const rawStatus = String(formData.get("status") ?? "").trim();
      const statusParsed = statusEnum.safeParse(rawStatus);
      if (!statusParsed.success) {
        return json({ error: "Status laporan harus aktif, ditangani, atau selesai." }, 400);
      }
      const rawNote = formData.get("note");
      if (typeof rawNote === "string" && rawNote.trim().length > 240) {
        return json({ error: "Catatan penanganan maksimal 240 karakter." }, 400);
      }
      const note = typeof rawNote === "string" ? rawNote.trim() : undefined;
      let proofImage: ProofImageInput | undefined;
      const file = formData.get("resolution_image");
      if (file instanceof File && file.size > 0) {
        if (file.size > MAX_REPORT_IMAGE_BYTES) {
          return json({ error: "Ukuran foto bukti melebihi batas 4 MB." }, 413);
        }
        const bytes = new Uint8Array(await file.arrayBuffer());
        const mime = validateImage(bytes, file.type);
        proofImage = { bytes, mime };
      }

      const report = await repository.updateReportStatus(id, statusParsed.data, note, actor, proofImage);
      if (!report) {
        return json({ error: "Laporan terverifikasi tidak ditemukan." }, 404);
      }
      const snapshot = await repository.snapshot();
      await autoDeliverAfterMutation(repository, alertBaseline, async () => snapshot.alerts);
      await repository.appendAuditLog({
        actor_id: auth.session.sub,
        actor_name: actor,
        action: "report.status",
        target_type: "report",
        target_id: id,
        summary: `Status laporan (${id.slice(0, 8)}) diubah ke ${statusParsed.data}${proofImage ? " dengan foto bukti" : ""}.`,
      });
      const labels = {
        aktif: "aktif kembali",
        ditangani: "sedang ditangani",
        selesai: "selesai ditangani",
      } as const;
      const response: UpdateReportStatusResponse = {
        ok: true,
        report,
        snapshot,
        message: proofImage
          ? `Status diperbarui menjadi ${labels[statusParsed.data]} dengan foto bukti penanganan.`
          : `Status laporan diperbarui menjadi ${labels[statusParsed.data]}. Skor risiko zona ikut dihitung ulang.`,
      };
      return json(response);
    }

    const parsed = bodySchema.safeParse(await request.json());
    if (!parsed.success) {
      return json({ error: parsed.error.issues[0]?.message ?? "Payload pembaruan laporan tidak valid." }, 400);
    }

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
      await autoDeliverAfterMutation(repository, alertBaseline, async () => snapshot.alerts);
      await repository.appendAuditLog({
        actor_id: auth.session.sub,
        actor_name: actor,
        action: `report.moderate.${parsed.data.moderation}`,
        target_type: "report",
        target_id: id,
        summary: `Moderasi laporan (${id.slice(0, 8)}): ${parsed.data.moderation}.`,
      });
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
    await autoDeliverAfterMutation(repository, alertBaseline, async () => snapshot.alerts);
    await repository.appendAuditLog({
      actor_id: auth.session.sub,
      actor_name: actor,
      action: "report.status",
      target_type: "report",
      target_id: id,
      summary: `Status laporan (${id.slice(0, 8)}) diubah ke ${nextStatus}.`,
    });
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
    if (error instanceof PayloadTooLargeError) return json({ error: error.message }, 413);
    if (error instanceof InputValidationError) return json({ error: error.message, field: error.field }, 400);
    if (error instanceof SyntaxError) return json({ error: "Body JSON tidak valid." }, 400);
    if (error instanceof TypeError && /form|multipart/i.test(error.message)) {
      return json({ error: "Form multipart tidak dapat dibaca." }, 400);
    }
    return serverError(error);
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const auth = await requireAdmin(request, "menghapus laporan");
  if (!auth.ok) return auth.response;

  try {
    const { id } = await context.params;
    if (!idSchema.safeParse(id).success) {
      return json({ error: "ID laporan tidak valid." }, 400);
    }
    const repository = getRepository();
    const deleted = await repository.deleteReport(id);
    if (!deleted) return json({ error: "Laporan tidak ditemukan." }, 404);
    await repository.appendAuditLog({
      actor_id: auth.session.sub,
      actor_name: auth.session.name,
      action: "report.delete",
      target_type: "report",
      target_id: id,
      summary: `Menghapus laporan (${id.slice(0, 8)}).`,
    });
    return json({ ok: true, deletedId: id, snapshot: await repository.snapshot(), message: "Laporan dihapus dan skor risiko diperbarui." });
  } catch (error) {
    return serverError(error);
  }
}
