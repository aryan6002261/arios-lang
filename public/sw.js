// Arios v20 Service Worker — Offline support with safe update notifications.
const CACHE_NAME = "arios-v20-cache-1";
const PRECACHE_URLS = [
  "/",
  "/index.html",
  "/tutorial.html",
  "/getting-started.html",
  "/cheatsheet.html",
  "/reference.html",
  "/gallery.html",
  "/limits.html",
  "/404.html",
  "/favicon.svg",
  "/manifest.webmanifest",
  "/libraries/index.json",
  "/libraries/template.ars",
  "/libraries/textHelper.ars",
  "/libraries/listHelper.ars",
  "/libraries/numberHelper.ars",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      Promise.allSettled(PRECACHE_URLS.map((u) => cache.add(u))),
    ),
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    caches.match(req).then((cached) => {
      const networkFetch = fetch(req)
        .then((resp) => {
          if (resp && resp.status === 200 && resp.type === "basic") {
            const copy = resp.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
          }
          return resp;
        })
        .catch(() => cached || caches.match("/index.html"));
      return cached || networkFetch;
    }),
  );
});
