import { NextResponse } from "next/server";
import { z } from "zod";
import { json, serverError } from "@/lib/api";
import {
  applySessionCookie,
  createOfficerSessionToken,
  isAllowedOfficerEmail,
  isProductionStrict,
  isSameOriginRequest,
  safeSecretEqual,
} from "@/lib/auth";
import { checkRateLimit, clientKeyFromRequest, rateLimitResponse } from "@/lib/rate-limit";
import { createClient } from "@supabase/supabase-js";
import { validSupabaseEnvironment } from "@/lib/repository/supabase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const loginSchema = z.object({
  mode: z.enum(["key", "supabase", "demo"]).optional(),
  name: z.string().trim().min(2).max(60).optional(),
  password: z.string().max(256).optional(),
  email: z.string().trim().email().max(120).optional(),
});

export async function POST(request: Request): Promise<Response> {
  if (!isSameOriginRequest(request)) {
    return json({ error: "Permintaan lintas asal ditolak." }, 403);
  }
  const rate = checkRateLimit("auth-login", clientKeyFromRequest(request), { max: 12, windowMs: 10 * 60_000 });
  if (!rate.allowed) {
    return rateLimitResponse(
      `Terlalu banyak percobaan masuk. Coba lagi dalam ${rate.retryAfterSeconds} detik.`,
      rate.retryAfterSeconds,
    );
  }

  try {
    const parsed = loginSchema.safeParse(await request.json());
    if (!parsed.success) {
      return json({ error: "Data masuk tidak valid." }, 400);
    }
    const { name, password, email } = parsed.data;
    const requestedMode = parsed.data.mode ?? (email ? "supabase" : "key");

    if (requestedMode === "supabase") {
      if (!validSupabaseEnvironment()) {
        return json({ error: "Supabase Auth belum dikonfigurasi pada server ini." }, 400);
      }
      if (!email || !password) {
        return json({ error: "Email dan kata sandi wajib diisi." }, 400);
      }
      const authClient = createClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL as string,
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY as string,
        { auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false } },
      );
      const { data, error } = await authClient.auth.signInWithPassword({ email, password });
      if (error || !data?.user) {
        return json({ error: "Email atau kata sandi petugas tidak cocok." }, 401);
      }
      const hasRole = data.user.app_metadata?.role === "officer" || isAllowedOfficerEmail(data.user.email);
      if (!hasRole) {
        return json({ error: "Akun ini tidak memiliki izin petugas DERAS." }, 403);
      }
      const displayName =
        (typeof data.user.user_metadata?.name === "string" && data.user.user_metadata.name.trim()) ||
        data.user.email ||
        "Petugas";
      const created = await createOfficerSessionToken({
        sub: data.user.id,
        name: displayName.slice(0, 60),
        role: "petugas",
        provider: "supabase",
      });
      if (!created) return json({ error: "Konfigurasi sesi server belum lengkap." }, 503);
      const response = NextResponse.json(
        { ok: true, session: created.session, message: `Masuk sebagai ${created.session.name}.` },
        { status: 200, headers: { "cache-control": "no-store, max-age=0" } },
      );
      applySessionCookie(response, created.token, request);
      return response;
    }

    const configuredKey = process.env.OFFICER_API_KEY?.trim();
    if (configuredKey) {
      if (!password || !safeSecretEqual(password.trim(), configuredKey)) {
        return json({ error: "Kunci petugas tidak valid." }, 401);
      }
      const displayName = name || "Petugas DERAS";
      const created = await createOfficerSessionToken({
        sub: "officer-key",
        name: displayName,
        role: "petugas",
        provider: "officer-key",
      });
      if (!created) return json({ error: "Konfigurasi sesi server belum lengkap." }, 503);
      const response = NextResponse.json(
        { ok: true, session: created.session, message: `Masuk sebagai ${created.session.name}.` },
        { status: 200, headers: { "cache-control": "no-store, max-age=0" } },
      );
      applySessionCookie(response, created.token, request);
      return response;
    }

    if (isProductionStrict()) {
      return json({ error: "Autentikasi petugas belum dikonfigurasi pada server produksi." }, 503);
    }

    // Local/demo open session so officers can test login/logout and audit trail actor names locally.
    const displayName = name || "Petugas Demo";
    const created = await createOfficerSessionToken({
      sub: `demo-${displayName.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 24) || "petugas"}`,
      name: displayName,
      role: "petugas",
      provider: "demo",
    });
    if (!created) return json({ error: "Gagal membuat sesi lokal." }, 503);
    const response = NextResponse.json(
      { ok: true, session: created.session, message: `Masuk dalam mode demo sebagai ${created.session.name}.` },
      { status: 200, headers: { "cache-control": "no-store, max-age=0" } },
    );
    applySessionCookie(response, created.token, request);
    return response;
  } catch (error) {
    if (error instanceof SyntaxError) return json({ error: "Body JSON tidak valid." }, 400);
    return serverError(error);
  }
}
