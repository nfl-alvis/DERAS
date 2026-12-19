import type { DashboardSnapshot, Report, ReportResponse } from "@/types/deras";

export class ApiRequestError extends Error {
  constructor(message: string, public readonly status = 0) {
    super(message);
    this.name = "ApiRequestError";
  }
}

async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    throw new ApiRequestError("Server mengirim respons yang tidak dapat dibaca.", response.status);
  }
}

function errorMessage(payload: unknown, fallback: string): string {
  if (typeof payload === "object" && payload !== null) {
    const value = payload as { error?: unknown; message?: unknown };
    if (typeof value.error === "string") return value.error;
    if (typeof value.message === "string") return value.message;
  }
  return fallback;
}

export async function fetchSnapshot(signal?: AbortSignal): Promise<DashboardSnapshot> {
  const response = await fetch("/api/snapshot", { cache: "no-store", signal });
  const payload = await readJson(response);
  if (!response.ok) throw new ApiRequestError(errorMessage(payload, "Data risiko belum dapat dimuat."), response.status);
  return payload as DashboardSnapshot;
}

export async function fetchOwnReports(signal?: AbortSignal): Promise<Report[]> {
  const response = await fetch("/api/snapshot/reports", { cache: "no-store", signal });
  const payload = await readJson(response);
  if (!response.ok) throw new ApiRequestError(errorMessage(payload, "Riwayat belum dapat dimuat."), response.status);

  if (Array.isArray(payload)) return payload as Report[];
  if (typeof payload === "object" && payload !== null) {
    const value = payload as { reports?: unknown; snapshot?: { reports?: unknown } };
    if (Array.isArray(value.reports)) return value.reports as Report[];
    if (Array.isArray(value.snapshot?.reports)) return value.snapshot.reports as Report[];
  }
  throw new ApiRequestError("Format data riwayat tidak dikenali.", response.status);
}

type SubmitCallbacks = {
  onProgress: (percent: number) => void;
  onVerifying: () => void;
};

export function submitReport(data: FormData, callbacks: SubmitCallbacks): Promise<ReportResponse> {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open("POST", "/api/reports");
    request.timeout = 120_000;

    request.upload.addEventListener("progress", (event) => {
      if (event.lengthComputable) callbacks.onProgress(Math.round((event.loaded / event.total) * 100));
    });
    request.upload.addEventListener("load", () => callbacks.onVerifying());
    request.addEventListener("load", () => {
      let payload: unknown;
      try {
        payload = JSON.parse(request.responseText) as unknown;
      } catch {
        reject(new ApiRequestError("Respons server tidak dapat dibaca. Silakan coba lagi.", request.status));
        return;
      }

      const candidate = (typeof payload === "object" && payload !== null ? payload : {}) as Partial<ReportResponse> & { error?: unknown };
      if (candidate.verification && typeof candidate.message === "string") {
        resolve(candidate as ReportResponse);
        return;
      }
      reject(new ApiRequestError(errorMessage(payload, "Laporan belum berhasil dikirim. Silakan coba lagi."), request.status));
    });
    request.addEventListener("error", () => {
      reject(new ApiRequestError("Tidak dapat terhubung ke server. Periksa internet; foto belum tersimpan sebagai laporan."));
    });
    request.addEventListener("timeout", () => {
      reject(new ApiRequestError("Verifikasi melewati batas waktu. Periksa Riwayat sebelum mengirim ulang."));
    });
    request.addEventListener("abort", () => reject(new ApiRequestError("Pengiriman dibatalkan.")));
    request.send(data);
  });
}
