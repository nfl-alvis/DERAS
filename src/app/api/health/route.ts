import { json } from "@/lib/api";
import { getRepository } from "@/lib/repository";
import { getSupabaseAdmin } from "@/lib/repository/supabase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(): Promise<Response> {
  const repository = getRepository();
  let dbOk = true;
  if (repository.mode === "supabase") {
    try {
      const { error } = await getSupabaseAdmin()
        .from("zones")
        .select("id", { count: "exact", head: true });
      dbOk = !error;
    } catch {
      dbOk = false;
    }
  }
  return json(
    {
      ok: dbOk,
      mode: repository.mode,
      timestamp: new Date().toISOString(),
    },
    dbOk ? 200 : 503,
  );
}
