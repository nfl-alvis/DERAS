import { z } from "zod";
import { json, serverError } from "@/lib/api";
import { checkRateLimitAsync, clientKeyFromRequest, rateLimitResponse } from "@/lib/rate-limit";
import { getRepository } from "@/lib/repository";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const idSchema = z.string().uuid();

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const rate = await checkRateLimitAsync("zone-history", clientKeyFromRequest(request), {
    max: 120,
    windowMs: 10 * 60_000,
  });
  if (!rate.allowed) {
    return rateLimitResponse(
      `Terlalu banyak permintaan riwayat zona. Coba lagi dalam ${rate.retryAfterSeconds} detik.`,
      rate.retryAfterSeconds,
    );
  }

  try {
    const { id } = await context.params;
    if (!idSchema.safeParse(id).success) {
      return json({ error: "ID zona tidak valid." }, 400);
    }
    const rawRange = new URL(request.url).searchParams.get("range");
    const range: "24h" | "7d" = rawRange === "7d" ? "7d" : "24h";
    const points = await getRepository().listZoneHistory(id, range);
    return json({ ok: true, zoneId: id, range, points });
  } catch (error) {
    return serverError(error);
  }
}
