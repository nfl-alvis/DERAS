import { NextResponse } from "next/server";

export class PayloadTooLargeError extends Error {
  constructor(message = "Ukuran permintaan melebihi batas unggahan (foto maks. 4 MB).") {
    super(message);
    this.name = "PayloadTooLargeError";
  }
}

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

/**
 * Reads multipart form data while enforcing a hard streamed byte limit so
 * chunked requests without Content-Length cannot buffer unbounded payloads in memory.
 */
export async function readBoundedFormData(
  request: Request,
  maxBytes = 5 * 1024 * 1024,
): Promise<FormData> {
  const contentLength = Number(request.headers.get("content-length") || 0);
  if (Number.isFinite(contentLength) && contentLength > maxBytes) {
    throw new PayloadTooLargeError();
  }
  const contentType = request.headers.get("content-type");
  if (!request.body) {
    return request.formData();
  }
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => undefined);
        throw new PayloadTooLargeError();
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  const headers = new Headers();
  if (contentType) headers.set("content-type", contentType);
  return new Response(merged, { headers }).formData();
}
