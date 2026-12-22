import { headers } from "next/headers";
import { AdminPortal } from "@/features/admin/admin-portal";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const configured = process.env.NEXT_PUBLIC_SITE_URL?.trim().replace(/\/+$/, "");
  let radarUrl = "/dashboard";
  if (configured && /^https?:\/\//i.test(configured)) {
    radarUrl = `${configured}/dashboard`;
  } else {
    const h = await headers();
    const host = (h.get("x-forwarded-host") || h.get("host") || "").split(",")[0].trim();
    const proto = (h.get("x-forwarded-proto") || "https").split(",")[0].trim();
    if (/^admin\./i.test(host)) {
      radarUrl = `${proto}://${host.replace(/^admin\./i, "")}/dashboard`;
    }
  }
  return <AdminPortal initialRadarUrl={radarUrl} />;
}
