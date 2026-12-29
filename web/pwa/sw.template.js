const CACHE = "__CACHE__";
const BASE = "__BASE__";
const PRECACHE = __PRECACHE__;

/**
 * Store a response without its Vary header. The precached request carries no
 * Accept-Encoding, so a later same-URL request would otherwise miss whenever
 * the server answers with `Vary: Accept-Encoding`.
 */
async function store(cache, url, response) {
  const headers = new Headers(response.headers);
  headers.delete("vary");
  const body = await response.arrayBuffer();
  await cache.put(
    url,
    new Response(body, { status: response.status, statusText: response.statusText, headers }),
  );
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      for (const url of PRECACHE) {
        const response = await fetch(new Request(url, { cache: "reload" }));
        if (!response.ok) throw new Error(`precache failed: ${url}`);
        await store(cache, url, response);
      }
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key)));
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Never let this worker serve a cached copy of itself, or deploys stall.
  if (url.pathname.endsWith("/sw.js")) {
    event.respondWith(fetch(request, { cache: "reload" }));
    return;
  }

  if (request.mode === "navigate") {
    // Bypass HTTP cache so a fresh GitHub Pages deploy is not hidden behind
    // a 10-minute index.html. Fall back to the cached shell when offline.
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE);
        try {
          const response = await fetch(request, { cache: "reload" });
          if (response.ok) await store(cache, `${BASE}index.html`, response.clone());
          return response;
        } catch {
          const shell = await cache.match(`${BASE}index.html`);
          if (shell) return shell;
          return new Response("离线且尚未缓存此页面。", {
            status: 503,
            headers: { "content-type": "text/plain; charset=utf-8" },
          });
        }
      })(),
    );
    return;
  }

  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      const hit = await cache.match(url.pathname);
      if (hit) return hit;
      try {
        const response = await fetch(request);
        // Hand the response over first; saving a large file must not delay the page.
        if (response.ok && response.type === "basic") event.waitUntil(store(cache, url.pathname, response.clone()));
        return response;
      } catch {
        return new Response("", { status: 504, statusText: "offline" });
      }
    })(),
  );
});
