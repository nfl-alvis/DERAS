import { z } from "zod";
import { json, serverError } from "@/lib/api";
import { requireAdmin } from "@/lib/auth";
import { getRepository } from "@/lib/repository";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const createOfficerSchema = z.object({
  name: z.string().trim().min(2, "Nama minimal 2 karakter.").max(60),
  email: z.string().trim().email("Format email tidak valid.").max(120),
  password: z.string().min(8, "Kata sandi minimal 8 karakter.").max(128),
  role: z.enum(["petugas", "admin"]).default("petugas"),
  active: z.boolean().optional(),
});

export async function GET(request: Request): Promise<Response> {
  const auth = await requireAdmin(request, "melihat daftar akun petugas");
  if (!auth.ok) return auth.response;

  try {
    return json(await getRepository().listOfficers());
  } catch (error) {
    return serverError(error);
  }
}

export async function POST(request: Request): Promise<Response> {
  const auth = await requireAdmin(request, "membuat akun petugas");
  if (!auth.ok) return auth.response;

  try {
    const parsed = createOfficerSchema.safeParse(await request.json());
    if (!parsed.success) {
      return json({ error: parsed.error.issues[0]?.message ?? "Data akun petugas tidak valid." }, 400);
    }
    const repo = getRepository();
    const account = await repo.createOfficer(parsed.data);
    await repo.appendAuditLog({
      actor_id: auth.session.sub,
      actor_name: auth.session.name,
      action: "officer.create",
      target_type: "officer",
      target_id: account.id,
      summary: `Membuat akun ${account.role} ${account.name} (${account.email}).`,
    });
    return json({ ok: true, officer: account, message: `Akun ${account.name} berhasil ditambahkan.` }, 201);
  } catch (error) {
    if (error instanceof SyntaxError) return json({ error: "Body JSON tidak valid." }, 400);
    if (error instanceof Error && error.message.startsWith("DUPLICATE_EMAIL:")) {
      return json({ error: "Email tersebut sudah terdaftar pada akun lain." }, 409);
    }
    return serverError(error);
  }
}
