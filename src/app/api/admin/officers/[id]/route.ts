import { z } from "zod";
import { json, serverError } from "@/lib/api";
import { requireAdmin } from "@/lib/auth";
import { getRepository } from "@/lib/repository";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const idSchema = z.string().uuid();
const updateOfficerSchema = z.object({
  name: z.string().trim().min(2).max(60).optional(),
  email: z.string().trim().email().max(120).optional(),
  role: z.enum(["petugas", "admin"]).optional(),
  active: z.boolean().optional(),
  password: z.string().min(8, "Kata sandi baru minimal 8 karakter.").max(128).optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const auth = await requireAdmin(request, "mengubah akun petugas");
  if (!auth.ok) return auth.response;

  try {
    const { id } = await context.params;
    if (!idSchema.safeParse(id).success) return json({ error: "ID akun tidak valid." }, 400);
    const parsed = updateOfficerSchema.safeParse(await request.json());
    if (!parsed.success) {
      return json({ error: parsed.error.issues[0]?.message ?? "Data pembaruan akun tidak valid." }, 400);
    }
    const repo = getRepository();
    if (auth.session.sub === id && (parsed.data.active === false || parsed.data.role === "petugas")) {
      return json({ error: "Tidak dapat menonaktifkan atau menurunkan peran akun yang sedang digunakan." }, 400);
    }
    if (parsed.data.active === false || parsed.data.role === "petugas") {
      const officers = await repo.listOfficers();
      const target = officers.find((o) => o.id === id);
      const activeAdmins = officers.filter((o) => o.active && o.role === "admin");
      if (target?.active && target.role === "admin" && activeAdmins.length <= 1) {
        return json({ error: "Tidak dapat menonaktifkan atau menurunkan admin aktif terakhir." }, 400);
      }
    }
    const updated = await repo.updateOfficer(id, parsed.data);
    if (!updated) return json({ error: "Akun petugas tidak ditemukan." }, 404);
    const changedFields = Object.keys(parsed.data).filter((k) => k !== "password");
    if (parsed.data.password) changedFields.push("password_reset");
    await repo.appendAuditLog({
      actor_id: auth.session.sub,
      actor_name: auth.session.name,
      action: "officer.update",
      target_type: "officer",
      target_id: updated.id,
      summary: `Memperbarui ${updated.name} (${changedFields.join(", ")}).`,
    });
    return json({ ok: true, officer: updated, message: `Akun ${updated.name} diperbarui.` });
  } catch (error) {
    if (error instanceof SyntaxError) return json({ error: "Body JSON tidak valid." }, 400);
    if (error instanceof Error && error.message.startsWith("DUPLICATE_EMAIL:")) {
      return json({ error: "Email tersebut sudah digunakan akun lain." }, 409);
    }
    if (error instanceof Error && error.message.startsWith("ADMIN_ENV_OVERRIDE:")) {
      return json({ error: error.message.replace("ADMIN_ENV_OVERRIDE:", "") }, 400);
    }
    if (error instanceof Error && error.message.startsWith("LAST_ADMIN:")) {
      return json({ error: error.message.replace("LAST_ADMIN:", "") }, 400);
    }
    return serverError(error);
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const auth = await requireAdmin(request, "menghapus akun petugas");
  if (!auth.ok) return auth.response;

  try {
    const { id } = await context.params;
    if (!idSchema.safeParse(id).success) return json({ error: "ID akun tidak valid." }, 400);
    if (auth.session.sub === id) {
      return json({ error: "Tidak dapat menghapus akun yang sedang aktif digunakan." }, 400);
    }
    const repo = getRepository();
    const officers = await repo.listOfficers();
    const target = officers.find((o) => o.id === id);
    const activeAdmins = officers.filter((o) => o.active && o.role === "admin");
    if (target?.active && target.role === "admin" && activeAdmins.length <= 1) {
      return json({ error: "Tidak dapat menghapus admin aktif terakhir." }, 400);
    }
    const deleted = await repo.deleteOfficer(id);
    if (!deleted) return json({ error: "Akun petugas tidak ditemukan." }, 404);
    await repo.appendAuditLog({
      actor_id: auth.session.sub,
      actor_name: auth.session.name,
      action: "officer.delete",
      target_type: "officer",
      target_id: id,
      summary: `Menghapus akun petugas (${id.slice(0, 8)}).`,
    });
    return json({ ok: true, deletedId: id, message: "Akun petugas dihapus." });
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("ADMIN_ENV_OVERRIDE:")) {
      return json({ error: error.message.replace("ADMIN_ENV_OVERRIDE:", "") }, 400);
    }
    if (error instanceof Error && error.message.startsWith("LAST_ADMIN:")) {
      return json({ error: error.message.replace("LAST_ADMIN:", "") }, 400);
    }
    return serverError(error);
  }
}
