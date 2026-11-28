/*
 * App-shell caching only. API responses are never cached here: the app keeps
 * the few records needed offline in IndexedDB and clears them on logout.
 */
const CACHE = "fieldops-shell-v1";

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      const response = await fetch("/index.html", { cache: "reload" });
      const html = await response.clone().text();

      await cache.put("/index.html", response);

      // Pre-cache every built asset listed by the build.
      const manifest = await fetch("/precache.json", { cache: "reload" })
        .then((r) => (r.ok ? r.json() : []))
        .catch(() => []);
      const linked = [...html.matchAll(/(?:src|href)="(\/[^"]+)"/g)].map((match) => match[1]);

      await cache.addAll([...new Set([...linked, ...manifest])]);
      await self.skipWaiting();
    })()
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);

  if (
    request.method !== "GET" ||
    url.origin !== self.location.origin ||
    url.pathname.startsWith("/api/") ||
    url.pathname.startsWith("/health")
  ) {
    return;
  }

  // Pages: fresh when online, cached shell when offline.
  if (request.mode === "navigate") {
    event.respondWith(fetch(request).catch(() => caches.match("/index.html", { ignoreVary: true })));
    return;
  }

  // Hashed assets never change, so the cache is safe to use first.
  event.respondWith(
    // Vary: Origin would otherwise hide precached files from module requests.
    caches.match(request, { ignoreVary: true }).then(
      (cached) =>
        cached ||
        fetch(request).then((response) => {
          if (response.ok) {
            const copy = response.clone();
            void caches.open(CACHE).then((cache) => cache.put(request, copy));
          }
          return response;
        })
    )
  );
});
