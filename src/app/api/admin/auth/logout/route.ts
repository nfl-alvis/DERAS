import { NextResponse } from "next/server";
import { json } from "@/lib/api";
import { clearAdminSessionCookie, isSameOriginRequest } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  if (!isSameOriginRequest(request)) {
    return json({ error: "Permintaan lintas asal ditolak." }, 403);
  }
  const response = NextResponse.json(
    { ok: true, message: "Sesi admin ditutup." },
    { status: 200, headers: { "cache-control": "no-store, max-age=0" } },
  );
  clearAdminSessionCookie(response, request);
  return response;
}
