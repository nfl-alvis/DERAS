import { json, serverDynamic, serverError, serverRuntime } from "@/lib/api";
import { getRepository } from "@/lib/repository";

export const runtime = serverRuntime;
export const dynamic = serverDynamic;

export async function GET(): Promise<Response> {
  try {
    return json(await getRepository().listReports());
  } catch (error) {
    return serverError(error);
  }
}
