/*
 * Mwanyi Ai service worker: makes the app shell open with no network.
 *
 * Data does not live here. Records are in IndexedDB (Dexie) and are sent by the sync
 * outbox in the page. This worker only caches the pages and static files needed to open
 * the app at a buying post with no signal.
 *
 * Bump VERSION on every deploy that changes the shell.
 */
const VERSION = "v3";
// A network that accepts the request and then says nothing would hold the splash for ever.
// After this long, a page we already have is shown instead.
const NAV_TIMEOUT_MS = 4000;

function pageFromCache(req) {
  return caches.match(req, { ignoreSearch: true }).then((hit) => hit || caches.match("/"));
}
const SHELL = `mwanyi-shell-${VERSION}`;
const STATIC = `mwanyi-static-${VERSION}`;
const ROUTES = ["/", "/login", "/field", "/intake", "/farmers", "/farmers/new", "/planting", "/market-board", "/dashboard", "/lots", "/admin"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(SHELL)
      // one failed route must not stop the others from being cached
      .then((c) => Promise.allSettled(ROUTES.map((r) => c.add(new Request(r, { cache: "reload" })))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("mwanyi-") && k !== SHELL && k !== STATIC).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return; // writes go through the sync outbox, never the cache
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // API calls are never cached here

  // Hashed build files and brand assets: cache first.
  if (url.pathname.startsWith("/_next/static/") || /\.(?:png|svg|ico|woff2?|ttf)$/.test(url.pathname)) {
    event.respondWith(
      caches.match(req).then((hit) => hit || fetch(req).then((res) => {
        if (res.ok) { const copy = res.clone(); caches.open(STATIC).then((c) => c.put(req, copy)); }
        return res;
      })),
    );
    return;
  }

  // Pages: network first so a deploy is picked up, cache when there is no network.
  if (req.mode === "navigate") {
    const network = fetch(req).then((res) => {
      // Keep the worker alive until the copy is stored, even if the page was already answered from the cache.
      if (res.ok) { const copy = res.clone(); event.waitUntil(caches.open(SHELL).then((c) => c.put(req, copy))); }
      return res;
    });
    event.respondWith(new Promise((resolve) => {
      let answered = false;
      const answer = (res) => { if (!answered) { answered = true; resolve(res); } };
      const timer = setTimeout(() => {
        // Slow network: show the stored page if there is one. If not, keep waiting for the network.
        pageFromCache(req).then((hit) => { if (hit) answer(hit); });
      }, NAV_TIMEOUT_MS);
      network.then(
        (res) => { clearTimeout(timer); answer(res); },
        () => { clearTimeout(timer); pageFromCache(req).then((hit) => answer(hit || Response.error())); },
      );
    }));
    return;
  }

  // Everything else on our origin (route data): network, then cache.
  event.respondWith(
    fetch(req).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(SHELL).then((c) => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match(req)),
  );
});

// Background Sync (Chromium only): wake any open page and ask it to drain the outbox.
self.addEventListener("sync", (event) => {
  if (event.tag === "mwanyi-outbox") {
    event.waitUntil(self.clients.matchAll().then((cs) => cs.forEach((c) => c.postMessage({ type: "sync-outbox" }))));
  }
});
