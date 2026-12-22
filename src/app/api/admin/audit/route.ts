import { z } from "zod";
import { json, serverError } from "@/lib/api";
import { requireAdmin } from "@/lib/auth";
import { getRepository } from "@/lib/repository";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const limitSchema = z.coerce.number().int().min(1).max(200);

export async function GET(request: Request): Promise<Response> {
  const auth = await requireAdmin(request, "melihat log audit admin");
  if (!auth.ok) return auth.response;

  try {
    const rawLimit = new URL(request.url).searchParams.get("limit");
    if (rawLimit === null || rawLimit.trim() === "") {
      return json(await getRepository().listAuditLog(50));
    }
    const parsed = limitSchema.safeParse(rawLimit);
    if (!parsed.success) {
      return json({ error: "Parameter limit harus berupa bilangan bulat antara 1 dan 200." }, 400);
    }
    return json(await getRepository().listAuditLog(parsed.data));
  } catch (error) {
    return serverError(error);
  }
}
