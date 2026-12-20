import { createHmac, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import type { OfficerSession } from "@/types/deras";
import { getRepository } from "@/lib/repository";
import { LocalRepository } from "@/lib/repository/local";
import { getSupabaseAdmin, validSupabaseEnvironment } from "@/lib/repository/supabase";

export const OFFICER_COOKIE_NAME = "deras_officer_session";
export const OFFICER_SESSION_TTL_SECONDS = 8 * 60 * 60;

export function safeSecretEqual(left: string, right: string): boolean {
  const a = createHmac("sha256", "deras-compare").update(left).digest();
  const b = createHmac("sha256", "deras-compare").update(right).digest();
  return timingSafeEqual(a, b);
}

export function isProductionStrict(): boolean {
  return process.env.NODE_ENV === "production" && process.env.ALLOW_UNAUTHENTICATED_DEMO !== "true";
}

export function getAuthMode(): "supabase" | "key" | "demo-open" {
  if (validSupabaseEnvironment()) return "supabase";
  if (process.env.OFFICER_API_KEY?.trim()) return "key";
  return "demo-open";
}

async function resolveSessionSecret(): Promise<string | null> {
  const envSecret = process.env.OFFICER_SESSION_SECRET?.trim() || process.env.OFFICER_API_KEY?.trim();
  if (envSecret && envSecret.length >= 8) return envSecret;
  if (isProductionStrict()) {
    const serviceRole = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
    return serviceRole && serviceRole.length >= 20 ? serviceRole : null;
  }
  const repo = getRepository();
  if (repo instanceof LocalRepository) {
    return repo.getOrCreateSessionSecret();
  }
  return process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || null;
}

function parseCookieHeader(header: string | null, name: string): string | null {
  if (!header) return null;
  for (const part of header.split(";")) {
    const eq = part.indexOf("=");
    if (eq < 0) continue;
    const key = part.slice(0, eq).trim();
    if (key === name) {
      return decodeURIComponent(part.slice(eq + 1).trim());
    }
  }
  return null;
}

function signPayload(payloadB64: string, secret: string): string {
  return createHmac("sha256", secret).update(payloadB64).digest("base64url");
}

export async function createOfficerSessionToken(session: Omit<OfficerSession, "exp">): Promise<{ token: string; session: OfficerSession } | null> {
  const secret = await resolveSessionSecret();
  if (!secret) return null;
  const full: OfficerSession = {
    ...session,
    exp: Math.floor(Date.now() / 1000) + OFFICER_SESSION_TTL_SECONDS,
  };
  const payloadB64 = Buffer.from(JSON.stringify(full), "utf8").toString("base64url");
  const sig = signPayload(payloadB64, secret);
  return { token: `${payloadB64}.${sig}`, session: full };
}

export async function verifyOfficerSessionToken(token: string | null): Promise<OfficerSession | null> {
  if (!token) return null;
  const dot = token.indexOf(".");
  if (dot <= 0) return null;
  const payloadB64 = token.slice(0, dot);
  const providedSig = token.slice(dot + 1);
  if (!payloadB64 || !providedSig) return null;
  const secret = await resolveSessionSecret();
  if (!secret) return null;
  const expectedSig = signPayload(payloadB64, secret);
  if (!safeSecretEqual(providedSig, expectedSig)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8")) as Partial<OfficerSession>;
    if (
      typeof parsed.sub !== "string" ||
      typeof parsed.name !== "string" ||
      parsed.role !== "petugas" ||
      typeof parsed.exp !== "number" ||
      parsed.exp <= Math.floor(Date.now() / 1000)
    ) {
      return null;
    }
    if (parsed.provider !== "officer-key" && parsed.provider !== "supabase" && parsed.provider !== "demo") {
      return null;
    }
    return parsed as OfficerSession;
  } catch {
    return null;
  }
}

export function isAllowedOfficerEmail(email: string | undefined): boolean {
  const raw = process.env.OFFICER_EMAILS?.trim();
  if (!raw) return true;
  if (!email) return false;
  const allowlist = raw
    .split(",")
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);
  if (allowlist.length === 0) return true;
  return allowlist.includes(email.toLowerCase());
}

export function isSameOriginRequest(request: Request): boolean {
  const secFetchSite = request.headers.get("sec-fetch-site")?.toLowerCase();
  if (secFetchSite && secFetchSite !== "same-origin" && secFetchSite !== "none") {
    return false;
  }
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try {
    const originHost = new URL(origin).host.toLowerCase();
    const requestHost = (request.headers.get("x-forwarded-host") || request.headers.get("host") || new URL(request.url).host).toLowerCase();
    return originHost === requestHost;
  } catch {
    return false;
  }
}

export interface AuthLookup {
  session: OfficerSession | null;
  viaCookie: boolean;
}

export async function lookupOfficerSession(request: Request): Promise<AuthLookup> {
  // 1. Static officer API key header (automation / CLI)
  const configuredKey = process.env.OFFICER_API_KEY?.trim();
  const providedKey = request.headers.get("x-officer-key")?.trim();
  if (configuredKey && providedKey && safeSecretEqual(providedKey, configuredKey)) {
    return {
      session: {
        sub: "officer-key",
        name: "Petugas Terotentikasi",
        role: "petugas",
        provider: "officer-key",
        exp: Math.floor(Date.now() / 1000) + OFFICER_SESSION_TTL_SECONDS,
      },
      viaCookie: false,
    };
  }

  // 2. Supabase Auth Bearer token (API integrations)
  const authHeader = request.headers.get("authorization");
  if (validSupabaseEnvironment() && authHeader?.toLowerCase().startsWith("bearer ")) {
    const bearer = authHeader.slice(7).trim();
    if (bearer) {
      try {
        const { data, error } = await getSupabaseAdmin().auth.getUser(bearer);
        const user = data?.user;
        const hasRole = user?.app_metadata?.role === "officer" || isAllowedOfficerEmail(user?.email);
        if (!error && user && hasRole) {
          return {
            session: {
              sub: user.id,
              name: (typeof user.user_metadata?.name === "string" && user.user_metadata.name.trim()) || user.email || "Petugas",
              role: "petugas",
              provider: "supabase",
              exp: Math.floor(Date.now() / 1000) + OFFICER_SESSION_TTL_SECONDS,
            },
            viaCookie: false,
          };
        }
      } catch {
        // Fall through to cookie check.
      }
    }
  }

  // 3. Signed HttpOnly session cookie
  const cookieToken = parseCookieHeader(request.headers.get("cookie"), OFFICER_COOKIE_NAME);
  const cookieSession = await verifyOfficerSessionToken(cookieToken);
  if (cookieSession) {
    return { session: cookieSession, viaCookie: true };
  }

  return { session: null, viaCookie: false };
}

export async function requireOfficer(
  request: Request,
  purpose = "mengakses fitur petugas",
): Promise<{ ok: true; session: OfficerSession } | { ok: false; response: NextResponse }> {
  const { session, viaCookie } = await lookupOfficerSession(request);
  if (session) {
    if (viaCookie && !["GET", "HEAD", "OPTIONS"].includes(request.method.toUpperCase()) && !isSameOriginRequest(request)) {
      return {
        ok: false,
        response: NextResponse.json(
          { error: "Permintaan lintas asal ditolak (CSRF)." },
          { status: 403, headers: { "cache-control": "no-store, max-age=0" } },
        ),
      };
    }
    return { ok: true, session };
  }

  const configuredKey = process.env.OFFICER_API_KEY?.trim();
  const hasSupabase = validSupabaseEnvironment();
  if (!isProductionStrict() && !configuredKey && !hasSupabase) {
    return {
      ok: true,
      session: {
        sub: "demo-open",
        name: "Petugas Demo",
        role: "petugas",
        provider: "demo",
        exp: Math.floor(Date.now() / 1000) + OFFICER_SESSION_TTL_SECONDS,
      },
    };
  }

  if (isProductionStrict() && !configuredKey && !hasSupabase) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Autentikasi petugas belum dikonfigurasi pada server produksi." },
        { status: 503, headers: { "cache-control": "no-store, max-age=0" } },
      ),
    };
  }

  return {
    ok: false,
    response: NextResponse.json(
      { error: `Akses petugas diperlukan untuk ${purpose}. Silakan masuk terlebih dahulu.` },
      { status: 401, headers: { "cache-control": "no-store, max-age=0" } },
    ),
  };
}

export async function requireDemoOrOfficer(
  request: Request,
): Promise<NextResponse | null> {
  const configuredDemo = process.env.DEMO_SIMULATION_KEY?.trim();
  const providedDemo = request.headers.get("x-demo-key")?.trim();
  if (configuredDemo && providedDemo && safeSecretEqual(providedDemo, configuredDemo)) {
    return null;
  }

  const { session, viaCookie } = await lookupOfficerSession(request);
  if (session) {
    if (viaCookie && !isSameOriginRequest(request)) {
      return NextResponse.json(
        { error: "Permintaan lintas asal ditolak (CSRF)." },
        { status: 403, headers: { "cache-control": "no-store, max-age=0" } },
      );
    }
    return null;
  }

  if (!isProductionStrict() && !configuredDemo) {
    return null;
  }

  if (isProductionStrict() && !configuredDemo && !process.env.OFFICER_API_KEY?.trim() && !validSupabaseEnvironment()) {
    return NextResponse.json(
      { error: "DEMO_SIMULATION_KEY atau autentikasi petugas wajib dikonfigurasi di produksi." },
      { status: 503, headers: { "cache-control": "no-store, max-age=0" } },
    );
  }

  return NextResponse.json(
    { error: "Kunci demo atau sesi petugas yang valid diperlukan untuk menjalankan simulasi." },
    { status: 401, headers: { "cache-control": "no-store, max-age=0" } },
  );
}

export function applySessionCookie(response: NextResponse, token: string, request: Request): void {
  const isHttps =
    request.headers.get("x-forwarded-proto") === "https" ||
    request.url.startsWith("https://");
  response.cookies.set(OFFICER_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: OFFICER_SESSION_TTL_SECONDS,
    secure: process.env.NODE_ENV === "production" && isHttps,
  });
}

export function clearSessionCookie(response: NextResponse): void {
  response.cookies.set(OFFICER_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
}
