import { createHmac, timingSafeEqual } from "node:crypto";

const MEDIA_URL_TTL_SECONDS = 60 * 60;

function signature(id: string, expires: number, secret: string): string {
  return createHmac("sha256", secret).update(`${id}:${expires}`).digest("base64url");
}

export function createLocalMediaUrl(id: string, secret: string, now = Date.now()): string {
  const expires = Math.floor(now / 1000) + MEDIA_URL_TTL_SECONDS;
  return `/api/reports/media/${encodeURIComponent(id)}?expires=${expires}&signature=${signature(id, expires, secret)}`;
}

export function verifyLocalMediaSignature(
  id: string,
  expiresText: string | null,
  providedSignature: string | null,
  secret: string,
  now = Date.now(),
): boolean {
  if (!expiresText || !providedSignature || !/^\d+$/.test(expiresText)) return false;
  const expires = Number(expiresText);
  if (!Number.isSafeInteger(expires) || expires < Math.floor(now / 1000)) return false;
  if (expires > Math.floor(now / 1000) + MEDIA_URL_TTL_SECONDS + 60) return false;
  const expected = Buffer.from(signature(id, expires, secret));
  const actual = Buffer.from(providedSignature);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}
