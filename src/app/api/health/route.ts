import { json } from "@/lib/api";
import { getRepository } from "@/lib/repository";
import { getSupabaseAdmin } from "@/lib/repository/supabase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PROBE_CACHE_MS = 10_000;
let cachedProbe: { ok: boolean; checkedAt: number } | null = null;

export async function GET(): Promise<Response> {
  const repository = getRepository();
  let dbOk = true;
  if (repository.mode === "supabase") {
    const now = Date.now();
    if (cachedProbe && now - cachedProbe.checkedAt < PROBE_CACHE_MS) {
      dbOk = cachedProbe.ok;
    } else {
      try {
        const { error } = await getSupabaseAdmin()
          .from("zones")
          .select("id")
          .limit(1)
          .abortSignal(AbortSignal.timeout(3000));
        dbOk = !error;
      } catch {
        dbOk = false;
      }
      cachedProbe = { ok: dbOk, checkedAt: now };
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
