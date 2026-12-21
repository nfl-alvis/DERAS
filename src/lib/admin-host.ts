export function normalizeHost(rawHost: string | null | undefined): string {
  if (!rawHost) return "";
  const first = rawHost.split(",")[0].trim().toLowerCase();
  if (!/^[a-z0-9.:\[\]-]+$/i.test(first)) return "";
  if (first.startsWith("[")) {
    const close = first.indexOf("]");
    return close > 0 ? first.slice(0, close + 1) : "";
  }
  return first.replace(/:\d+$/, "");
}

export function isAdminHost(rawHost: string | null | undefined): boolean {
  const host = normalizeHost(rawHost);
  if (!host) return false;
  const configured = (process.env.ADMIN_SUBDOMAIN_HOSTS || "")
    .split(",")
    .map((entry) => normalizeHost(entry))
    .filter(Boolean);
  if (configured.includes(host)) return true;
  return host.startsWith("admin.") || host === "admin";
}

export function resolveAdminSubdomainOrigin(rawHost: string | null | undefined, protocol = "https:"): string | null {
  const safeProtocol = protocol.startsWith("http:") ? "http:" : "https:";
  const fullHost = (rawHost || "").split(",")[0].trim().toLowerCase();
  if (!fullHost || !/^[a-z0-9.:\[\]-]+$/i.test(fullHost)) return null;
  const configured = (process.env.ADMIN_SUBDOMAIN_HOSTS || "")
    .split(",")
    .map((entry) => entry.trim().toLowerCase())
    .filter((entry) => Boolean(entry) && (entry.includes(".") || entry.startsWith("[")) && /^[a-z0-9.:\[\]-]+$/i.test(entry));
  if (configured.length > 0) {
    return `${safeProtocol}//${configured[0]}`;
  }
  const bare = normalizeHost(fullHost);
  if (!bare) return null;
  const portMatch = bare.startsWith("[")
    ? fullHost.slice(bare.length).match(/^:(\d+)$/)
    : fullHost.match(/:(\d+)$/);
  const portSuffix = portMatch ? `:${portMatch[1]}` : "";
  if (bare.startsWith("admin.")) return `${safeProtocol}//${bare}${portSuffix}`;
  if (bare === "localhost" || bare === "127.0.0.1" || bare === "[::1]") {
    return `${safeProtocol}//admin.localhost${portSuffix}`;
  }
  return `${safeProtocol}//admin.${bare.replace(/^www\./, "")}${portSuffix}`;
}
