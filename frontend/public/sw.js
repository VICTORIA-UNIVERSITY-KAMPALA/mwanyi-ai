/*
 * Mwanyi Ai service worker: makes the app shell open with no network.
 *
 * Data does not live here. Records are in IndexedDB (Dexie) and are sent by the sync
 * outbox in the page. This worker only caches the pages and static files needed to open
 * the app at a buying post with no signal.
 *
 * Bump VERSION on every deploy that changes the shell. Photographs are kept apart, in a
 * cache with no version in its name, so a deploy does not make a phone fetch them again.
 */
const VERSION = "v5";
// A network that accepts the request and then says nothing would hold the splash for ever.
// After this long, a page we already have is shown instead.
const NAV_TIMEOUT_MS = 4000;

function pageFromCache(req) {
  return caches.match(req, { ignoreSearch: true }).then((hit) => hit || caches.match("/"));
}
const SHELL = `mwanyi-shell-${VERSION}`;
const STATIC = `mwanyi-static-${VERSION}`;
const PHOTOS = "mwanyi-photos";
const ROUTES = ["/", "/login", "/field", "/intake", "/farmers", "/farmers/new", "/planting", "/market-board", "/dashboard", "/lots", "/admin", "/settings"];

// The list of shipped photographs, written by scripts/photos/export.mjs. The browser compares this file
// too when it looks for a new worker, so a new set of photos installs without a change to VERSION.
try { importScripts("/sw-photos.js"); } catch (e) { /* no list: photos are still stored as they are seen */ }
const PHOTO_FILES = self.PHOTO_FILES || [];
const PHOTO_PRECACHE = self.PHOTO_PRECACHE || [];
// /images/p/<photo>-<width>.<hash of the bytes>.webp: the name never changes what it holds.
const HASHED_PHOTO = /^\/images\/p\/([a-z0-9-]+)-\d+\.[0-9a-f]{10}\.(?:webp|avif)$/;

self.addEventListener("install", (event) => {
  event.waitUntil(
    Promise.all([
      caches.open(SHELL)
        // one failed route must not stop the others from being cached
        .then((c) => Promise.allSettled(ROUTES.map((r) => c.add(new Request(r, { cache: "reload" }))))),
      // The photos the app's own screens use. One already stored is not fetched again.
      caches.open(PHOTOS)
        .then((c) => Promise.allSettled(PHOTO_PRECACHE.map((p) => c.match(p).then((hit) => hit || c.add(p))))),
    ]).then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("mwanyi-") && k !== SHELL && k !== STATIC && k !== PHOTOS).map((k) => caches.delete(k))))
      // Photo files that are no longer shipped are dropped. With no list, nothing is.
      .then(() => (PHOTO_FILES.length ? caches.open(PHOTOS) : null))
      .then((c) => c && c.keys().then((reqs) => Promise.all(reqs.map((r) => {
        const path = new URL(r.url).pathname;
        return HASHED_PHOTO.test(path) && !PHOTO_FILES.includes(path) ? c.delete(r) : null;
      }))))
      .then(() => self.clients.claim()),
  );
});

// Photographs: stored copy first, in a cache that outlives VERSION.
function photo(event, req, path) {
  const hashed = HASHED_PHOTO.exec(path);
  return caches.open(PHOTOS).then((c) => c.match(path).then((hit) => {
    const fromNetwork = () => fetch(req).then((res) => {
      if (res.ok) { const copy = res.clone(); event.waitUntil(c.put(path, copy)); }
      return res;
    });
    // A hashed name never changes its bytes: the stored copy is final and the network is not asked.
    if (hit && hashed) return hit;
    // Any other name can change: show the stored copy now and renew it behind.
    if (hit) { event.waitUntil(fromNetwork().catch(() => {})); return hit; }
    return fromNetwork().catch(() => otherSize(c, hashed).then((other) => other || Response.error()));
  }));
}

// No network and this exact file was never stored: another stored size of the same photograph will do.
function otherSize(c, hashed) {
  if (!hashed) return Promise.resolve(undefined);
  return c.keys().then((reqs) => {
    const same = reqs.find((r) => { const m = HASHED_PHOTO.exec(new URL(r.url).pathname); return m && m[1] === hashed[1]; });
    return same ? c.match(same) : undefined;
  });
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return; // writes go through the sync outbox, never the cache
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // API calls are never cached here

  if (/\.(?:webp|avif)$/.test(url.pathname)) {
    event.respondWith(photo(event, req, url.pathname));
    return;
  }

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
