// Cache only public practice assets and explicitly requested voice runtime modules. Never store sessions, server responses or API requests.
const nameOfCache = "hotseat-offline-v6";
const paths = ["/offline.html", "/offline.js", "/offline.css", "/hotseat-192.png", "/hotseat-512.png",
  "/lab/v1/offline.js", "/lab/v1/javascript.js", "/lab/v1/sql.js", "/lab/v1/sql-wasm-browser.wasm"];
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
  if (url.pathname === "/voice/worker.mjs" || /^\/voice\/v2\/.*\.m?js$/.test(url.pathname)) {
    event.respondWith((async () => {
      const cache = await caches.open("hotseat-voice-v2").catch(() => null);
      if (!cache) return fetch(request);
      if (url.pathname.startsWith("/voice/v2/")) {
        const saved=await cache.match(request);
        if (saved) return saved;
      }
      try {
        const res = await fetch(request);
        if (res.ok) await cache.put(request,res.clone()).catch(() => undefined);
        return res;
      } catch { return (await cache.match(request)) || Response.error(); }
    })());
  } else if (paths.includes(url.pathname) && !url.search) {
    event.respondWith(caches.open(nameOfCache).then(async (cache) => (await cache.match(request)) || fetch(request)));
  } else if (request.mode === "navigate") {
    event.respondWith(fetch(request).catch(async () => (await caches.match("/offline.html", { cacheName: nameOfCache })) || Response.error()));
  }
});
