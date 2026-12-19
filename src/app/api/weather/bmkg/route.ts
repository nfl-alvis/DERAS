import { json, serverDynamic, serverError, serverRuntime } from "@/lib/api";
import { InputValidationError, parseAdm4 } from "@/lib/validation";
import { getBmkgWeather } from "@/lib/weather";

export const runtime = serverRuntime;
export const dynamic = serverDynamic;

export async function GET(request: Request): Promise<Response> {
  try {
    const adm4 = parseAdm4(new URL(request.url).searchParams.get("adm4")) as string;
    return json(await getBmkgWeather(adm4));
  } catch (error) {
    if (error instanceof InputValidationError) return json({ error: error.message }, 400);
    return serverError(error);
  }
}
