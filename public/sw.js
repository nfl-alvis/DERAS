const SHELL_CACHE = "deras-lapor-shell-v5";
const PAGES_CACHE = "deras-lapor-pages-v5";
const RUNTIME_CACHE = "deras-lapor-runtime-v5";
const MAX_RUNTIME_ENTRIES = 60;
const OFFLINE_URL = "/lapor/offline";
const INSTALL_ASSETS = [
  OFFLINE_URL,
  "/manifest.webmanifest",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/icon-maskable-512.png",
  "/icons/badge-96.png",
];

function isCacheableResponse(response) {
  if (!response || !response.ok) return false;
  if (response.headers.has("set-cookie")) return false;
  const cacheControl = (response.headers.get("cache-control") || "").toLowerCase();
  if (cacheControl.includes("no-store") || cacheControl.includes("private")) return false;
  return true;
}

async function trimRuntimeCache(cache) {
  const keys = await cache.keys();
  if (keys.length <= MAX_RUNTIME_ENTRIES) return;
  const overflow = keys.length - MAX_RUNTIME_ENTRIES;
  await Promise.all(keys.slice(0, overflow).map((key) => cache.delete(key)));
}

async function putRuntime(request, response) {
  if (!isCacheableResponse(response)) return;
  const cache = await caches.open(RUNTIME_CACHE);
  await cache.put(request, response.clone());
  await trimRuntimeCache(cache);
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE).then(async (cache) => {
      await Promise.all(
        INSTALL_ASSETS.map(async (asset) => {
          try {
            await cache.add(asset);
          } catch {
            if (asset === OFFLINE_URL) throw new Error("Halaman offline wajib tersedia");
          }
        }),
      );
      await self.skipWaiting();
    }),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    Promise.all([
      caches.keys().then((keys) =>
        Promise.all(keys.filter((key) => ![SHELL_CACHE, PAGES_CACHE, RUNTIME_CACHE].includes(key)).map((key) => caches.delete(key))),
      ),
      self.clients.claim(),
    ]),
  );
});

async function networkFirstNavigation(request) {
  const pagesCache = await caches.open(PAGES_CACHE);
  try {
    const response = await fetch(request);
    if (isCacheableResponse(response) && new URL(request.url).pathname === "/lapor") {
      await pagesCache.put("/lapor", response.clone());
    }
    return response;
  } catch {
    return (await pagesCache.match(request)) || (await pagesCache.match("/lapor")) || (await caches.match(OFFLINE_URL)) || Response.error();
  }
}

async function cacheFirstAsset(request) {
  const cached = await caches.match(request);
  if (cached) return cached;
  try {
    const response = await fetch(request);
    if (isCacheableResponse(response)) {
      await putRuntime(request, response);
    }
    return response;
  } catch {
    return Response.error();
  }
}

async function networkFirstAsset(request) {
  const cached = await caches.match(request);
  try {
    const response = await fetch(request);
    if (isCacheableResponse(response)) {
      await putRuntime(request, response);
    }
    return response;
  } catch {
    return cached || Response.error();
  }
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  // Never intercept API calls, admin surfaces, or heavy immutable 3D/geo assets.
  if (
    url.pathname.startsWith("/api/") ||
    url.pathname === "/admin" ||
    url.pathname.startsWith("/admin/") ||
    url.pathname.startsWith("/textures/") ||
    url.pathname.startsWith("/hdri/") ||
    url.pathname.startsWith("/geo/")
  ) {
    return;
  }

  if (request.mode === "navigate" && (url.pathname === "/lapor" || url.pathname.startsWith("/lapor/"))) {
    event.respondWith(networkFirstNavigation(request));
    return;
  }

  if (["script", "style", "manifest"].includes(request.destination)) {
    event.respondWith(networkFirstAsset(request));
    return;
  }

  if (["image", "font"].includes(request.destination)) {
    event.respondWith(cacheFirstAsset(request));
  }
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const rawUrl = typeof event.notification.data?.url === "string" ? event.notification.data.url : "/lapor";
  let targetUrl = "/lapor";
  try {
    const parsed = new URL(rawUrl, self.location.origin);
    if (parsed.origin === self.location.origin && (parsed.pathname === "/lapor" || parsed.pathname === "/dashboard")) {
      targetUrl = parsed.pathname;
    }
  } catch {
    targetUrl = "/lapor";
  }
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(async (clients) => {
      const existing = clients.find((client) => new URL(client.url).pathname === targetUrl);
      if (existing) {
        await existing.focus();
        return;
      }
      await self.clients.openWindow(targetUrl);
    }),
  );
});
