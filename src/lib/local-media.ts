import { createHmac, timingSafeEqual } from "node:crypto";

export type LocalMediaKind = "report" | "proof";

const MEDIA_URL_TTL_SECONDS = 60 * 60;

function signature(id: string, expires: number, secret: string, kind: LocalMediaKind): string {
  const payload = kind === "proof" ? `${id}:proof:${expires}` : `${id}:${expires}`;
  return createHmac("sha256", secret).update(payload).digest("base64url");
}

export function createLocalMediaUrl(
  id: string,
  secret: string,
  now = Date.now(),
  kind: LocalMediaKind = "report",
): string {
  const expires = Math.floor(now / 1000) + MEDIA_URL_TTL_SECONDS;
  const kindParam = kind === "proof" ? "&kind=proof" : "";
  return `/api/reports/media/${encodeURIComponent(id)}?expires=${expires}&signature=${signature(id, expires, secret, kind)}${kindParam}`;
}

export function verifyLocalMediaSignature(
  id: string,
  expiresText: string | null,
  providedSignature: string | null,
  secret: string,
  now = Date.now(),
  kind: LocalMediaKind = "report",
): boolean {
  if (!expiresText || !providedSignature || !/^\d+$/.test(expiresText)) return false;
  const expires = Number(expiresText);
  if (!Number.isSafeInteger(expires) || expires < Math.floor(now / 1000)) return false;
  if (expires > Math.floor(now / 1000) + MEDIA_URL_TTL_SECONDS + 60) return false;
  const expected = Buffer.from(signature(id, expires, secret, kind));
  const actual = Buffer.from(providedSignature);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}
