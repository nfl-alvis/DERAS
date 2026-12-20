import { NextResponse } from "next/server";
import { isProductionStrict, safeSecretEqual } from "@/lib/auth";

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
  if (configured) {
    const provided = request.headers.get("x-demo-key")?.trim() ?? "";
    if (!provided || !safeSecretEqual(provided, configured)) {
      return json({ error: "Kunci demo tidak valid atau tidak diberikan." }, 401);
    }
    return null;
  }
  if (isProductionStrict()) {
    return json({ error: "DEMO_SIMULATION_KEY belum dikonfigurasi pada server produksi." }, 503);
  }
  return null;
}

export function requireOfficerKey(request: Request, purpose = "mengakses operasi petugas"): NextResponse | null {
  const configured = process.env.OFFICER_API_KEY?.trim();
  if (configured) {
    const provided = request.headers.get("x-officer-key")?.trim() ?? "";
    if (!provided || !safeSecretEqual(provided, configured)) {
      return json({ error: `Akses petugas diperlukan untuk ${purpose}.` }, 401);
    }
    return null;
  }
  if (isProductionStrict()) {
    return json({ error: "OFFICER_API_KEY belum dikonfigurasi pada server produksi." }, 503);
  }
  return null;
}
