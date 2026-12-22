const SHELL_CACHE = "deras-lapor-shell-v7";
const PAGES_CACHE = "deras-lapor-pages-v7";
const STATIC_CACHE = "deras-lapor-static-v7";
const IMAGE_CACHE = "deras-lapor-images-v7";
const MAX_STATIC_ENTRIES = 80;
const MAX_IMAGE_ENTRIES = 40;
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
  if (!response || !response.ok || response.redirected) return false;
  if (response.type !== "basic") return false;
  if (response.headers.has("set-cookie")) return false;
  const cacheControl = (response.headers.get("cache-control") || "").toLowerCase();
  if (cacheControl.includes("no-store") || cacheControl.includes("private")) return false;
  return true;
}

async function trimCache(cache, maxEntries) {
  const keys = await cache.keys();
  if (keys.length <= maxEntries) return;
  const overflow = keys.length - maxEntries;
  await Promise.all(keys.slice(0, overflow).map((key) => cache.delete(key)));
}

async function putInCache(cacheName, request, response, maxEntries) {
  if (!isCacheableResponse(response)) return;
  const cache = await caches.open(cacheName);
  await cache.put(request, response.clone());
  await trimCache(cache, maxEntries);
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
  const keep = [SHELL_CACHE, PAGES_CACHE, STATIC_CACHE, IMAGE_CACHE];
  event.waitUntil(
    Promise.all([
      caches.keys().then((keys) =>
        Promise.all(keys.filter((key) => !keep.includes(key)).map((key) => caches.delete(key))),
      ),
      self.clients.claim(),
    ]),
  );
});

async function networkFirstNavigation(request) {
  const pagesCache = await caches.open(PAGES_CACHE);
  const url = new URL(request.url);
  try {
    const response = await fetch(request);
    if (isCacheableResponse(response) && url.pathname === "/lapor") {
      await pagesCache.put("/lapor", response.clone());
    }
    return response;
  } catch {
    if (url.pathname === OFFLINE_URL) {
      const shellCache = await caches.open(SHELL_CACHE);
      return (await shellCache.match(OFFLINE_URL)) || Response.error();
    }
    return (
      (await pagesCache.match(request)) ||
      (await pagesCache.match("/lapor")) ||
      (await (await caches.open(SHELL_CACHE)).match(OFFLINE_URL)) ||
      Response.error()
    );
  }
}

async function cacheFirstAsset(request, cacheName, maxEntries) {
  const shellCache = await caches.open(SHELL_CACHE);
  const shellHit = await shellCache.match(request);
  if (shellHit) return shellHit;
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  if (cached) return cached;
  try {
    const response = await fetch(request);
    if (isCacheableResponse(response)) {
      await putInCache(cacheName, request, response, maxEntries);
    }
    return response;
  } catch {
    return Response.error();
  }
}

async function networkFirstAsset(request, cacheName, maxEntries) {
  const shellCache = await caches.open(SHELL_CACHE);
  const shellHit = await shellCache.match(request);
  if (shellHit) return shellHit;
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  try {
    const response = await fetch(request);
    if (isCacheableResponse(response)) {
      await putInCache(cacheName, request, response, maxEntries);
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

  if (["script", "style", "manifest", "font"].includes(request.destination)) {
    event.respondWith(networkFirstAsset(request, STATIC_CACHE, MAX_STATIC_ENTRIES));
    return;
  }

  if (request.destination === "image") {
    event.respondWith(cacheFirstAsset(request, IMAGE_CACHE, MAX_IMAGE_ENTRIES));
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
