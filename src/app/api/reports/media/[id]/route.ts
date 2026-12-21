import { serverError } from "@/lib/api";
import { getRepository } from "@/lib/repository";
import { LocalRepository } from "@/lib/repository/local";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  try {
    const { id } = await context.params;
    const repository = getRepository();
    if (!(repository instanceof LocalRepository)) {
      return Response.json({ error: "Media disediakan melalui signed URL Supabase." }, { status: 404 });
    }
    const url = new URL(request.url);
    const kind = url.searchParams.get("kind") === "proof" ? "proof" : "report";
    const media = await repository.getMedia(
      id,
      url.searchParams.get("expires"),
      url.searchParams.get("signature"),
      kind,
    );
    if (!media) {
      return Response.json({ error: "Media tidak ditemukan atau signed URL tidak valid." }, { status: 404 });
    }
    return new Response(new Uint8Array(media.bytes), {
      headers: {
        "content-type": media.mime,
        "cache-control": "private, max-age=300",
        "x-content-type-options": "nosniff",
        "content-disposition": "inline",
      },
    });
  } catch (error) {
    return serverError(error);
  }
}
