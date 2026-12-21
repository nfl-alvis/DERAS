export function normalizeHost(rawHost: string | null | undefined): string {
  if (!rawHost) return "";
  return rawHost.split(",")[0].trim().toLowerCase().replace(/:\d+$/, "");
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
  const fullHost = (rawHost || "").split(",")[0].trim().toLowerCase();
  if (!fullHost) return null;
  const configured = (process.env.ADMIN_SUBDOMAIN_HOSTS || "")
    .split(",")
    .map((entry) => entry.trim().toLowerCase())
    .filter((entry) => Boolean(entry) && entry.includes("."));
  if (configured.length > 0) {
    return `${protocol}//${configured[0]}`;
  }
  const bare = normalizeHost(fullHost);
  const portMatch = fullHost.match(/:(\d+)$/);
  const portSuffix = portMatch ? `:${portMatch[1]}` : "";
  if (bare.startsWith("admin.")) return `${protocol}//${bare}${portSuffix}`;
  if (bare === "localhost" || bare === "127.0.0.1") {
    return `${protocol}//admin.localhost${portSuffix}`;
  }
  return `${protocol}//admin.${bare.replace(/^www\./, "")}${portSuffix}`;
}
