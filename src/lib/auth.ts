import { createHmac, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import type { OfficerSession } from "@/types/deras";
import { getRepository } from "@/lib/repository";
import { LocalRepository } from "@/lib/repository/local";
import { getSupabaseAdmin, validSupabaseEnvironment } from "@/lib/repository/supabase";

export const OFFICER_COOKIE_NAME = "deras_officer_session";
export const ADMIN_COOKIE_NAME = "deras_admin_session";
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
  if (process.env.OFFICER_API_KEY?.trim() || process.env.ADMIN_API_KEY?.trim()) return "key";
  return "demo-open";
}

type SessionScope = "officer" | "admin";

async function resolveSessionSecret(scope: SessionScope = "officer"): Promise<Buffer | null> {
  const dedicatedAdminSecret = process.env.ADMIN_SESSION_SECRET?.trim();
  const officerSessionSecret = process.env.OFFICER_SESSION_SECRET?.trim();
  const adminKey = process.env.ADMIN_API_KEY?.trim();
  const officerKey = process.env.OFFICER_API_KEY?.trim();
  const serviceRole = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

  // Never allow OFFICER_API_KEY alone to sign admin-scope cookies.
  const envSecret =
    scope === "admin"
      ? dedicatedAdminSecret || officerSessionSecret || adminKey
      : officerSessionSecret || officerKey || adminKey;

  let baseSecret: string | null = null;
  const minLen = isProductionStrict() ? 16 : 8;
  if (envSecret && envSecret.length >= minLen) {
    baseSecret = envSecret;
  } else if (isProductionStrict()) {
    baseSecret = serviceRole && serviceRole.length >= 20 ? serviceRole : null;
  } else {
    const repo = getRepository();
    if (repo instanceof LocalRepository) {
      baseSecret = await repo.getOrCreateSessionSecret();
    } else {
      baseSecret = serviceRole || null;
    }
  }
  if (!baseSecret) return null;
  return createHmac("sha256", baseSecret).update(`deras-session:${scope}:v1`).digest();
}

function parseCookieHeader(header: string | null, name: string): string | null {
  if (!header) return null;
  for (const part of header.split(";")) {
    const eq = part.indexOf("=");
    if (eq < 0) continue;
    const key = part.slice(0, eq).trim();
    if (key === name) {
      try {
        return decodeURIComponent(part.slice(eq + 1).trim());
      } catch {
        return null;
      }
    }
  }
  return null;
}

function signPayload(payloadB64: string, secret: Buffer): string {
  return createHmac("sha256", secret).update(payloadB64).digest("base64url");
}

const VALID_PROVIDERS = new Set(["officer-key", "admin-key", "supabase", "local-account", "demo"]);

export async function createOfficerSessionToken(
  session: Omit<OfficerSession, "exp">,
  scope: SessionScope = "officer",
): Promise<{ token: string; session: OfficerSession } | null> {
  const secret = await resolveSessionSecret(scope);
  if (!secret) return null;
  const full: OfficerSession = {
    ...session,
    exp: Math.floor(Date.now() / 1000) + OFFICER_SESSION_TTL_SECONDS,
  };
  const payloadB64 = Buffer.from(JSON.stringify(full), "utf8").toString("base64url");
  const sig = signPayload(payloadB64, secret);
  return { token: `${payloadB64}.${sig}`, session: full };
}

export async function verifyOfficerSessionToken(
  token: string | null,
  scope: SessionScope = "officer",
): Promise<OfficerSession | null> {
  if (!token) return null;
  const dot = token.indexOf(".");
  if (dot <= 0) return null;
  const payloadB64 = token.slice(0, dot);
  const providedSig = token.slice(dot + 1);
  if (!payloadB64 || !providedSig) return null;
  const secret = await resolveSessionSecret(scope);
  if (!secret) return null;
  const expectedSig = signPayload(payloadB64, secret);
  if (!safeSecretEqual(providedSig, expectedSig)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8")) as Partial<OfficerSession>;
    if (
      typeof parsed.sub !== "string" ||
      typeof parsed.name !== "string" ||
      (parsed.role !== "petugas" && parsed.role !== "admin") ||
      typeof parsed.exp !== "number" ||
      parsed.exp <= Math.floor(Date.now() / 1000) ||
      typeof parsed.provider !== "string" ||
      !VALID_PROVIDERS.has(parsed.provider)
    ) {
      return null;
    }
    return parsed as OfficerSession;
  } catch {
    return null;
  }
}

function parseAllowlist(raw: string | undefined): string[] {
  if (!raw?.trim()) return [];
  return raw
    .split(",")
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);
}

export function isAllowedAdminEmail(email: string | undefined): boolean {
  const allowlist = parseAllowlist(process.env.ADMIN_EMAILS);
  if (allowlist.length === 0) return false;
  return Boolean(email && allowlist.includes(email.toLowerCase()));
}

export function isAllowedOfficerEmail(email: string | undefined): boolean {
  if (isAllowedAdminEmail(email)) return true;
  const allowlist = parseAllowlist(process.env.OFFICER_EMAILS);
  if (allowlist.length === 0) {
    return Boolean(email && process.env.NODE_ENV !== "production");
  }
  return Boolean(email && allowlist.includes(email.toLowerCase()));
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
    const rawRequestHost = request.headers.get("x-forwarded-host") || request.headers.get("host") || new URL(request.url).host;
    const requestHost = rawRequestHost.split(",")[0].trim().toLowerCase();
    return originHost === requestHost;
  } catch {
    return false;
  }
}

async function validateActiveCookieSession(
  session: OfficerSession,
  requireAdminRole: boolean,
): Promise<OfficerSession | null> {
  if (session.provider === "supabase") {
    if (!validSupabaseEnvironment()) return null;
    try {
      const { data, error } = await getSupabaseAdmin().auth.admin.getUserById(session.sub);
      const user = data?.user;
      const isBanned = Boolean(user?.banned_until && Date.parse(user.banned_until) > Date.now());
      if (error || !user || isBanned) return null;
      const isAdmin = user.app_metadata?.role === "admin" || isAllowedAdminEmail(user.email);
      const isOfficer = user.app_metadata?.role === "officer" || isAllowedOfficerEmail(user.email);
      if (requireAdminRole ? !isAdmin : !isAdmin && !isOfficer) return null;
      return { ...session, role: isAdmin ? "admin" : "petugas" };
    } catch {
      return null;
    }
  }
  if (session.provider === "local-account") {
    try {
      const officers = await getRepository().listOfficers();
      const account = officers.find((o) => o.id === session.sub);
      if (!account || !account.active) return null;
      if (requireAdminRole && account.role !== "admin") return null;
      return { ...session, role: account.role, name: account.name };
    } catch {
      return null;
    }
  }
  if (session.provider === "admin-key") {
    return process.env.ADMIN_API_KEY?.trim() ? session : null;
  }
  if (session.provider === "officer-key") {
    if (requireAdminRole) return null;
    return process.env.OFFICER_API_KEY?.trim() ? session : null;
  }
  if (session.provider === "demo") {
    if (isProductionStrict() || validSupabaseEnvironment()) return null;
    return session;
  }
  return null;
}

export interface AuthLookup {
  session: OfficerSession | null;
  viaCookie: boolean;
}

export async function lookupAdminSession(request: Request): Promise<AuthLookup> {
  // 1. Static admin API key header
  const configuredAdminKey = process.env.ADMIN_API_KEY?.trim();
  const providedAdminKey = request.headers.get("x-admin-key")?.trim();
  if (configuredAdminKey && providedAdminKey && safeSecretEqual(providedAdminKey, configuredAdminKey)) {
    return {
      session: {
        sub: "admin-key",
        name: "Admin Sistem",
        role: "admin",
        provider: "admin-key",
        exp: Math.floor(Date.now() / 1000) + OFFICER_SESSION_TTL_SECONDS,
      },
      viaCookie: false,
    };
  }

  // 2. Supabase Auth Bearer token with admin role
  const authHeader = request.headers.get("authorization");
  if (validSupabaseEnvironment() && authHeader?.toLowerCase().startsWith("bearer ")) {
    const bearer = authHeader.slice(7).trim();
    if (bearer) {
      try {
        const { data, error } = await getSupabaseAdmin().auth.getUser(bearer);
        const user = data?.user;
        const isBanned = Boolean(user?.banned_until && Date.parse(user.banned_until) > Date.now());
        const isAdmin = user?.app_metadata?.role === "admin" || isAllowedAdminEmail(user?.email);
        if (!error && user && !isBanned && isAdmin) {
          return {
            session: {
              sub: user.id,
              email: user.email,
              name: (typeof user.user_metadata?.name === "string" && user.user_metadata.name.trim()) || user.email || "Admin",
              role: "admin",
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

  // 3. Dedicated admin HttpOnly cookie (strictly requires role === "admin" and active account)
  const adminToken = parseCookieHeader(request.headers.get("cookie"), ADMIN_COOKIE_NAME);
  const adminCookie = await verifyOfficerSessionToken(adminToken, "admin");
  if (adminCookie && adminCookie.role === "admin") {
    const verified = await validateActiveCookieSession(adminCookie, true);
    if (verified) return { session: verified, viaCookie: true };
  }

  return { session: null, viaCookie: false };
}

export async function lookupOfficerSession(request: Request): Promise<AuthLookup> {
  // 1. Static officer API key header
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

  // 2. Supabase Auth Bearer token (officer or admin)
  const authHeader = request.headers.get("authorization");
  if (validSupabaseEnvironment() && authHeader?.toLowerCase().startsWith("bearer ")) {
    const bearer = authHeader.slice(7).trim();
    if (bearer) {
      try {
        const { data, error } = await getSupabaseAdmin().auth.getUser(bearer);
        const user = data?.user;
        const isBanned = Boolean(user?.banned_until && Date.parse(user.banned_until) > Date.now());
        const isAdmin = user?.app_metadata?.role === "admin" || isAllowedAdminEmail(user?.email);
        const isOfficer = user?.app_metadata?.role === "officer" || isAllowedOfficerEmail(user?.email);
        if (!error && user && !isBanned && (isAdmin || isOfficer)) {
          return {
            session: {
              sub: user.id,
              email: user.email,
              name: (typeof user.user_metadata?.name === "string" && user.user_metadata.name.trim()) || user.email || "Petugas",
              role: isAdmin ? "admin" : "petugas",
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

  // 3. Officer cookie (verified active, or admin cookie elevating into Radar)
  const cookieToken = parseCookieHeader(request.headers.get("cookie"), OFFICER_COOKIE_NAME);
  const cookieSession = await verifyOfficerSessionToken(cookieToken);
  if (cookieSession) {
    const verified = await validateActiveCookieSession(cookieSession, false);
    if (verified) return { session: verified, viaCookie: true };
  }

  const adminLookup = await lookupAdminSession(request);
  if (adminLookup.session) return adminLookup;

  return { session: null, viaCookie: false };
}

export async function requireAdmin(
  request: Request,
  purpose = "mengakses konsol admin",
): Promise<{ ok: true; session: OfficerSession } | { ok: false; response: NextResponse }> {
  const { session, viaCookie } = await lookupAdminSession(request);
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

  // If authenticated as an active petugas only, explicitly return 403 Forbidden;
  // if the petugas cookie was revoked/deactivated, return 401 (never fall through to demo-admin).
  const officerCookie = await verifyOfficerSessionToken(
    parseCookieHeader(request.headers.get("cookie"), OFFICER_COOKIE_NAME),
    "officer",
  );
  if (officerCookie && officerCookie.role === "petugas") {
    const activeOfficer = await validateActiveCookieSession(officerCookie, false);
    if (activeOfficer) {
      return {
        ok: false,
        response: NextResponse.json(
          { error: `Izin admin diperlukan untuk ${purpose}.` },
          { status: 403, headers: { "cache-control": "no-store, max-age=0" } },
        ),
      };
    }
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Sesi petugas sudah tidak aktif. Silakan masuk sebagai admin." },
        { status: 401, headers: { "cache-control": "no-store, max-age=0" } },
      ),
    };
  }

  const hasAdminKey = Boolean(process.env.ADMIN_API_KEY?.trim());
  const hasSupabase = validSupabaseEnvironment();
  if (!isProductionStrict() && !hasAdminKey && !hasSupabase) {
    return {
      ok: true,
      session: {
        sub: "admin-demo",
        name: "Admin Demo",
        role: "admin",
        provider: "demo",
        exp: Math.floor(Date.now() / 1000) + OFFICER_SESSION_TTL_SECONDS,
      },
    };
  }

  if (isProductionStrict() && !hasAdminKey && !hasSupabase) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "ADMIN_API_KEY atau Supabase Auth admin belum dikonfigurasi di server produksi." },
        { status: 503, headers: { "cache-control": "no-store, max-age=0" } },
      ),
    };
  }

  return {
    ok: false,
    response: NextResponse.json(
      { error: `Sesi admin diperlukan untuk ${purpose}. Silakan masuk terlebih dahulu.` },
      { status: 401, headers: { "cache-control": "no-store, max-age=0" } },
    ),
  };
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

  const configuredKey = process.env.OFFICER_API_KEY?.trim() || process.env.ADMIN_API_KEY?.trim();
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

function isRequestHttps(request?: Request): boolean {
  if (!request) return true;
  const forwardedProto = (request.headers.get("x-forwarded-proto") || "").split(",")[0].trim().toLowerCase();
  return forwardedProto === "https" || request.url.startsWith("https://");
}

function setNamedCookie(response: NextResponse, cookieName: string, token: string, request: Request): void {
  response.cookies.set(cookieName, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: OFFICER_SESSION_TTL_SECONDS,
    secure: isProductionStrict() || (process.env.NODE_ENV === "production" && isRequestHttps(request)),
  });
}

export function applySessionCookie(response: NextResponse, token: string, request: Request): void {
  setNamedCookie(response, OFFICER_COOKIE_NAME, token, request);
}

export function applyAdminSessionCookie(response: NextResponse, token: string, request: Request): void {
  setNamedCookie(response, ADMIN_COOKIE_NAME, token, request);
}

export function clearSessionCookie(response: NextResponse, request?: Request): void {
  response.cookies.set(OFFICER_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
    secure: isProductionStrict() || (process.env.NODE_ENV === "production" && isRequestHttps(request)),
  });
}

export function clearAdminSessionCookie(response: NextResponse, request?: Request): void {
  response.cookies.set(ADMIN_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
    secure: isProductionStrict() || (process.env.NODE_ENV === "production" && isRequestHttps(request)),
  });
}
