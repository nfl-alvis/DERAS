import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { z } from "zod";
import { json, serverError } from "@/lib/api";
import {
  applyAdminSessionCookie,
  createOfficerSessionToken,
  isAllowedAdminEmail,
  isProductionStrict,
  isSameOriginRequest,
  safeSecretEqual,
} from "@/lib/auth";
import { checkRateLimitAsync, clientKeyFromRequest, rateLimitResponse } from "@/lib/rate-limit";
import { getRepository } from "@/lib/repository";
import { validSupabaseEnvironment } from "@/lib/repository/supabase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const loginSchema = z.object({
  mode: z.enum(["key", "supabase", "local-account", "demo"]).optional(),
  name: z.string().trim().min(2).max(60).optional(),
  email: z.string().trim().email().max(120).optional(),
  password: z.string().max(256).optional(),
});

export async function POST(request: Request): Promise<Response> {
  if (!isSameOriginRequest(request)) {
    return json({ error: "Permintaan lintas asal ditolak." }, 403);
  }
  const rate = await checkRateLimitAsync("admin-login", clientKeyFromRequest(request), { max: 10, windowMs: 10 * 60_000 });
  if (!rate.allowed) {
    return rateLimitResponse(
      `Terlalu banyak percobaan masuk admin. Coba lagi dalam ${rate.retryAfterSeconds} detik.`,
      rate.retryAfterSeconds,
    );
  }

  try {
    const parsed = loginSchema.safeParse(await request.json());
    if (!parsed.success) return json({ error: "Data masuk admin tidak valid." }, 400);
    const { mode, name, email, password } = parsed.data;
    if (email) {
      const emailRate = await checkRateLimitAsync("admin-login-email", email.toLowerCase(), { max: 6, windowMs: 10 * 60_000 });
      if (!emailRate.allowed) {
        return rateLimitResponse(
          `Terlalu banyak percobaan masuk untuk akun admin ini. Coba lagi dalam ${emailRate.retryAfterSeconds} detik.`,
          emailRate.retryAfterSeconds,
        );
      }
    }
    const requestedMode = mode ?? (email ? (validSupabaseEnvironment() ? "supabase" : "local-account") : "key");
    const repo = getRepository();

    if (requestedMode === "supabase") {
      if (!validSupabaseEnvironment()) {
        return json({ error: "Supabase Auth belum dikonfigurasi." }, 400);
      }
      if (!email || !password) return json({ error: "Email dan kata sandi wajib diisi." }, 400);
      const authClient = createClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL as string,
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY as string,
        { auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false } },
      );
      const { data, error } = await authClient.auth.signInWithPassword({ email, password });
      if (error || !data?.user) return json({ error: "Email atau kata sandi admin tidak cocok." }, 401);
      const isAdmin = data.user.app_metadata?.role === "admin" || isAllowedAdminEmail(data.user.email);
      if (!isAdmin) return json({ error: "Akun ini tidak memiliki hak akses admin." }, 403);
      const displayName =
        (typeof data.user.user_metadata?.name === "string" && data.user.user_metadata.name.trim()) ||
        "Admin";
      const created = await createOfficerSessionToken({
        sub: data.user.id,
        email: data.user.email,
        name: displayName.slice(0, 60),
        role: "admin",
        provider: "supabase",
      }, "admin");
      if (!created) return json({ error: "Konfigurasi sesi server belum lengkap." }, 503);
      await repo.appendAuditLog({
        actor_id: created.session.sub,
        actor_name: created.session.name,
        action: "admin.login",
        target_type: "auth",
        target_id: created.session.sub,
        summary: `Login admin via Supabase Auth (${data.user.email}).`,
      });
      const response = NextResponse.json(
        { ok: true, session: created.session, message: `Masuk sebagai ${created.session.name}.` },
        { status: 200, headers: { "cache-control": "no-store, max-age=0" } },
      );
      applyAdminSessionCookie(response, created.token, request);
      return response;
    }

    if (requestedMode === "local-account") {
      if (!email || !password) return json({ error: "Email dan kata sandi wajib diisi." }, 400);
      const account = await repo.verifyLocalOfficerCredentials(email, password);
      if (!account) return json({ error: "Email atau kata sandi tidak cocok, atau akun nonaktif." }, 401);
      if (account.role !== "admin") return json({ error: "Akun ini berstatus petugas, bukan admin." }, 403);
      const created = await createOfficerSessionToken({
        sub: account.id,
        email: account.email,
        name: account.name,
        role: "admin",
        provider: "local-account",
      }, "admin");
      if (!created) return json({ error: "Gagal membuat sesi admin." }, 503);
      await repo.appendAuditLog({
        actor_id: account.id,
        actor_name: account.name,
        action: "admin.login",
        target_type: "auth",
        target_id: account.id,
        summary: `Login admin lokal (${account.email}).`,
      });
      const response = NextResponse.json(
        { ok: true, session: created.session, message: `Masuk sebagai ${account.name}.` },
        { status: 200, headers: { "cache-control": "no-store, max-age=0" } },
      );
      applyAdminSessionCookie(response, created.token, request);
      return response;
    }

    const configuredAdminKey = process.env.ADMIN_API_KEY?.trim();
    if (configuredAdminKey) {
      if (!password || !safeSecretEqual(password.trim(), configuredAdminKey)) {
        return json({ error: "Kunci admin (ADMIN_API_KEY) tidak valid." }, 401);
      }
      const created = await createOfficerSessionToken({
        sub: "admin-key",
        name: name || "Admin Sistem",
        role: "admin",
        provider: "admin-key",
      }, "admin");
      if (!created) return json({ error: "Konfigurasi sesi server belum lengkap." }, 503);
      await repo.appendAuditLog({
        actor_id: created.session.sub,
        actor_name: created.session.name,
        action: "admin.login",
        target_type: "auth",
        target_id: created.session.sub,
        summary: "Login admin menggunakan ADMIN_API_KEY.",
      });
      const response = NextResponse.json(
        { ok: true, session: created.session, message: `Masuk sebagai ${created.session.name}.` },
        { status: 200, headers: { "cache-control": "no-store, max-age=0" } },
      );
      applyAdminSessionCookie(response, created.token, request);
      return response;
    }

    if (isProductionStrict() || validSupabaseEnvironment()) {
      return json({ error: "Mode demo dinonaktifkan. Gunakan akun Supabase Auth atau ADMIN_API_KEY." }, validSupabaseEnvironment() ? 401 : 503);
    }

    const displayName = name || "Admin Demo";
    const created = await createOfficerSessionToken({
      sub: `admin-demo-${displayName.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 20) || "root"}`,
      name: displayName,
      role: "admin",
      provider: "demo",
    }, "admin");
    if (!created) return json({ error: "Gagal membuat sesi admin demo." }, 503);
    await repo.appendAuditLog({
      actor_id: created.session.sub,
      actor_name: created.session.name,
      action: "admin.login",
      target_type: "auth",
      target_id: created.session.sub,
      summary: "Login admin mode demo lokal.",
    });
    const response = NextResponse.json(
      { ok: true, session: created.session, message: `Masuk mode demo sebagai ${created.session.name}.` },
      { status: 200, headers: { "cache-control": "no-store, max-age=0" } },
    );
    applyAdminSessionCookie(response, created.token, request);
    return response;
  } catch (error) {
    if (error instanceof SyntaxError) return json({ error: "Body JSON tidak valid." }, 400);
    return serverError(error);
  }
}
