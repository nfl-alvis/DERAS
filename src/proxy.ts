import { NextResponse, type NextRequest } from "next/server";
import { isAdminHost, resolveAdminSubdomainOrigin } from "@/lib/admin-host";

const STATIC_OR_API_PREFIX = /^\/(api|_next|icons|textures|hdri|geo|illustrations|seed)(\/|$)/;

/**
 * Next.js 16 subdomain proxy:
 * Routes requests arriving on `admin.*` (e.g. `admin.localhost:3000` or `admin.domain.com`)
 * directly into the `/admin` portal surface with `noindex, nofollow`.
 * On the main domain, redirects `/admin*` to the admin subdomain when `ADMIN_ENFORCE_SUBDOMAIN=true`.
 */
export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  if (
    STATIC_OR_API_PREFIX.test(pathname) ||
    pathname === "/favicon.svg" ||
    pathname === "/manifest.webmanifest" ||
    pathname === "/sw.js" ||
    pathname === "/robots.txt" ||
    pathname === "/sitemap.xml"
  ) {
    return NextResponse.next();
  }

  const host = request.headers.get("x-forwarded-host") || request.headers.get("host");
  const rawProto = (request.headers.get("x-forwarded-proto") || "").split(",")[0].trim().toLowerCase();
  const protocol = rawProto === "http" || rawProto === "https" ? `${rawProto}:` : request.nextUrl.protocol;

  if (isAdminHost(host)) {
    const rewrittenPath = pathname === "/"
      ? "/admin"
      : pathname.startsWith("/admin")
        ? pathname
        : `/admin${pathname}`;
    const url = request.nextUrl.clone();
    url.pathname = rewrittenPath;
    url.search = search;
    const response = NextResponse.rewrite(url);
    response.headers.set("x-deras-surface", "admin");
    response.headers.set("x-robots-tag", "noindex, nofollow");
    return response;
  }

  if (
    process.env.ADMIN_ENFORCE_SUBDOMAIN === "true" &&
    (pathname === "/admin" || pathname.startsWith("/admin/"))
  ) {
    const targetOrigin = resolveAdminSubdomainOrigin(host, protocol);
    if (targetOrigin) {
      const stripped = pathname.replace(/^\/admin/, "") || "/";
      return NextResponse.redirect(`${targetOrigin}${stripped}${search}`, 308);
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!api/|_next/static|_next/image|favicon.svg|.*\\.(?:png|jpg|jpeg|webp|hdr|geojson|svg|ico)$).*)"],
};
