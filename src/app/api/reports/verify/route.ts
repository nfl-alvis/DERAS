import { POST as createReport } from "@/app/api/reports/route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  const response = await createReport(request);
  const headers = new Headers(response.headers);
  headers.set("deprecation", "true");
  headers.set("link", '</api/reports>; rel="successor-version"');
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}
