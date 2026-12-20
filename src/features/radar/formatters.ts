export function formatDateTime(value: string | null | undefined) {
  if (!value) return "Waktu tidak tersedia";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Waktu tidak tersedia";
  return new Intl.DateTimeFormat("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

export function formatTime(value: string | null | undefined) {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "-";
  return new Intl.DateTimeFormat("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).format(date);
}

export function relativeTime(value: string) {
  const elapsed = Date.now() - new Date(value).getTime();
  if (!Number.isFinite(elapsed)) return "Waktu tidak diketahui";
  const absolute = Math.max(0, elapsed);
  if (absolute < 60_000) return "Baru saja";
  if (absolute < 3_600_000) return `${Math.floor(absolute / 60_000)} mnt lalu`;
  if (absolute < 86_400_000) return `${Math.floor(absolute / 3_600_000)} jam lalu`;
  return formatDateTime(value);
}

export function issueLabel(type: string) {
  const labels: Record<string, string> = {
    drainase_tersumbat: "Drainase tersumbat",
    genangan: "Genangan aktif",
    sungai_meluap: "Sungai meluap",
    tidak_valid: "Tidak tervalidasi",
  };
  return labels[type] ?? type.replaceAll("_", " ");
}

export function sourceLabel(source: string) {
  const normalized = source.toLowerCase();
  if (normalized.includes("fallback")) return "Data fallback";
  if (normalized.includes("cache")) return "Cache BMKG";
  if (normalized.includes("simulasi")) return "Simulasi BMKG";
  if (normalized.includes("bmkg")) return "BMKG";
  if (normalized.includes("seed")) return "Data demo lokal";
  return source;
}

export async function readApiError(response: Response) {
  try {
    const body = (await response.json()) as { error?: string; details?: string; message?: string };
    return body.error ?? body.details ?? body.message ?? `Permintaan gagal (${response.status})`;
  } catch {
    return `Permintaan gagal (${response.status})`;
  }
}
