import { NextResponse } from "next/server";
import { clearAdminSessionCookie, clearSessionCookie, isSameOriginRequest } from "@/lib/auth";
import { json } from "@/lib/api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  if (!isSameOriginRequest(request)) {
    return json({ error: "Permintaan lintas asal ditolak." }, 403);
  }
  const response = NextResponse.json(
    { ok: true, message: "Sesi petugas ditutup." },
    { status: 200, headers: { "cache-control": "no-store, max-age=0" } },
  );
  clearSessionCookie(response, request);
  clearAdminSessionCookie(response, request);
  return response;
}
