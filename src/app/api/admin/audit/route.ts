import { json, serverError } from "@/lib/api";
import { requireAdmin } from "@/lib/auth";
import { getRepository } from "@/lib/repository";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request): Promise<Response> {
  const auth = await requireAdmin(request, "melihat log audit admin");
  if (!auth.ok) return auth.response;

  try {
    const url = new URL(request.url);
    const limitParam = Number(url.searchParams.get("limit") || 50);
    const limit = Number.isFinite(limitParam) ? limitParam : 50;
    return json(await getRepository().listAuditLog(limit));
  } catch (error) {
    return serverError(error);
  }
}
