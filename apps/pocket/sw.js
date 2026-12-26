const prefix = "deeplistener-pocket-";
const name = prefix + "__BUILD__";
const assets = "__ASSETS__";
self.addEventListener("install", (event) =>
  event.waitUntil(caches.open(name).then((cache) => cache.addAll(assets))),
);
self.addEventListener("activate", (event) =>
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys())
        if (key.startsWith(prefix) && key !== name) await caches.delete(key);
      await self.clients.claim();
    })(),
  ),
);
self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET" || url.origin !== location.origin) return;
  const resource =
    event.request.mode === "navigate"
      ? "index.html"
      : assets.find((a) => new URL(a, self.registration.scope).pathname === url.pathname);
  if (resource)
    event.respondWith(
      caches.open(name).then(async (cache) => (await cache.match(resource)) || fetch(event.request)),
    );
});
