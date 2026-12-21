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
