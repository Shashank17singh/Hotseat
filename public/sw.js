// Only cache the generic question deck and icons. Never store sessions, server responses or API requests.
const nameOfCache = "hotseat-offline-v1";
const paths = ["/offline.html", "/offline.js", "/offline.css", "/hotseat-192.png", "/hotseat-512.png"];
self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(nameOfCache).then((cache) => cache.addAll(paths)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) if (key.startsWith("hotseat-offline-") && key !== nameOfCache) await caches.delete(key);
    await self.clients.claim();
  })());
});
self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;
  if (paths.includes(url.pathname) && !url.search) {
    event.respondWith(caches.open(nameOfCache).then(async (cache) => (await cache.match(request)) || fetch(request)));
  } else if (request.mode === "navigate") {
    event.respondWith(fetch(request).catch(async () => (await caches.match("/offline.html", { cacheName: nameOfCache })) || Response.error()));
  }
});
