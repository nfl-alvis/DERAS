import { NextResponse } from "next/server";

export function json(data: unknown, status = 200): NextResponse {
  return NextResponse.json(data, {
    status,
    headers: { "cache-control": "no-store, max-age=0" },
  });
}

export function serverError(error: unknown): NextResponse {
  console.error("DERAS API error", error);
  return json({ error: "Layanan DERAS sedang tidak tersedia. Silakan coba kembali." }, 500);
}

export function requireDemoKey(request: Request): NextResponse | null {
  const configured = process.env.DEMO_SIMULATION_KEY?.trim();
  if (configured && request.headers.get("x-demo-key") !== configured) {
    return json({ error: "Kunci demo tidak valid atau tidak diberikan." }, 401);
  }
  return null;
}

export const serverRuntime = "nodejs";
export const serverDynamic = "force-dynamic";
