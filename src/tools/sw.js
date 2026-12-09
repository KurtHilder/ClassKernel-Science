// ClassKernel Science's service worker: what lets the installed app (or the
// site, once visited) open with no signal. vite.config.ts builds it into
// dist/sw.js, filling in VERSION and FILES — every file of that build — so the
// first visit downloads the whole site into the browser's cache.
//
// A new version installs in the background and waits: the open page keeps the
// files it started with (a tool's code is loaded only when it is opened, so
// swapping them under it would break the next tool). The page offers "Reload"
// (src/tools/pwa.ts), and otherwise the new version starts the next time the
// app is opened afresh.

const VERSION = "__VERSION__";
const FILES = __FILES__;
const PREFIX = "ck-science-";
const CACHE = PREFIX + VERSION;

const inScope = (file) => new URL(file, self.registration.scope).href;

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES.map(inScope))));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) if (key.startsWith(PREFIX) && key !== CACHE) await caches.delete(key);
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") self.skipWaiting();
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET" || new URL(request.url).origin !== self.location.origin) return;
  // Every address is the one page (a tool is #/<id>): answer it from the cache.
  const lookup = request.mode === "navigate" ? inScope("index.html") : request;
  event.respondWith(
    caches
      .open(CACHE)
      // ignoreVary: a server's "Vary: Origin" would otherwise refuse the cached copy to a
      // module script's request, which carries an Origin the precache's request didn't.
      .then((cache) => cache.match(lookup, { ignoreSearch: true, ignoreVary: true }))
      .then((hit) => hit || fetch(request)),
  );
});
