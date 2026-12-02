/*
 * App-shell caching only. API responses are never cached here: the app keeps
 * the few records needed offline in IndexedDB and clears them on logout.
 */
const CACHE = "fieldops-shell-v1";
// Development registers "/sw.js?dev": push only, no offline caching.
const DEV = new URL(self.location.href).searchParams.has("dev");

self.addEventListener("install", (event) => {
  if (DEV) {
    event.waitUntil(self.skipWaiting());
    return;
  }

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
    DEV ||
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


self.addEventListener("push", (event) => {
  let message = {};

  try {
    message = event.data ? event.data.json() : {};
  } catch {
    // A payload that is not JSON still deserves a visible alert.
  }

  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });

      // An open, focused app already shows its own message.
      if (windows.some((client) => client.focused)) return;

      await self.registration.showNotification(message.title || "SimpliField", {
        body: message.body || "You have a new notification",
        tag: message.tag,
        icon: "/favicon.svg",
        data: { url: message.url || "/app/notifications" },
      });
    })()
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();

  const target = new URL(event.notification.data?.url || "/app/notifications", self.location.origin);

  // Only ever open pages of this app.
  if (target.origin !== self.location.origin) return;

  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      const existing = windows.find((client) => new URL(client.url).origin === self.location.origin);

      if (existing) {
        await existing.focus();
        // navigate() fails for pages this worker does not control.
        await existing.navigate(target.href).catch(() => self.clients.openWindow(target.href));
        return;
      }

      await self.clients.openWindow(target.href);
    })()
  );
});
