import { json, serverError } from "@/lib/api";
import { getAuthMode, requireAdmin } from "@/lib/auth";
import { getRepository } from "@/lib/repository";
import { validSupabaseEnvironment } from "@/lib/repository/supabase";
import { telegramConfigured } from "@/lib/telegram";
import type { AdminDashboardSummary } from "@/types/deras";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request): Promise<Response> {
  const auth = await requireAdmin(request, "melihat ringkasan konsol admin");
  if (!auth.ok) return auth.response;

  try {
    const repo = getRepository();
    const [snapshot, reviewReports, officers, settings, auditLog] = await Promise.all([
      repo.snapshot(),
      repo.listReviewReports(),
      repo.listOfficers(),
      repo.getSettings(),
      repo.listAuditLog(40),
    ]);
    const summary: AdminDashboardSummary = {
      counts: {
        officers: officers.length,
        activeOfficers: officers.filter((o) => o.active).length,
        admins: officers.filter((o) => o.role === "admin").length,
        zones: snapshot.zones.length,
        verifiedReports: snapshot.reports.length,
        reviewQueue: reviewReports.length,
        alerts: snapshot.alerts.length,
      },
      mode: repo.mode,
      authMode: getAuthMode(),
      integrations: {
        supabase: validSupabaseEnvironment(),
        gemini: Boolean(process.env.GEMINI_API_KEY?.trim()),
        bmkg: true,
        telegram: telegramConfigured(),
        upstashRedis: Boolean(
          process.env.UPSTASH_REDIS_REST_URL?.trim() && process.env.UPSTASH_REDIS_REST_TOKEN?.trim(),
        ),
        cronSecret: Boolean(process.env.CRON_SECRET?.trim()),
        officerKey: Boolean(process.env.OFFICER_API_KEY?.trim()),
        adminKey: Boolean(process.env.ADMIN_API_KEY?.trim()),
        demoKey: Boolean(process.env.DEMO_SIMULATION_KEY?.trim()),
      },
      settings,
      auditLog,
      updated_at: new Date().toISOString(),
    };
    return json(summary);
  } catch (error) {
    return serverError(error);
  }
}
