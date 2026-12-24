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

/** The page for an address that isn't a file: it opens the tool that the address names (public/404.html). */
const NOT_FOUND = "404.html";

const inScope = (file) => new URL(file, self.registration.scope).href;

// GitHub Pages lets a browser keep any file for ten minutes. For the files in assets/ that is fine: their
// names change with their contents. The others keep their names from one version to the next, so the
// browser's copy may be the last version's: "reload" asks the site itself.
const fresh = (file) => new Request(inScope(file), { cache: file.startsWith("assets/") ? "default" : "reload" });

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      // The page first, and only this version's own. An older page asks for files that are gone: kept here,
      // it would open blank from then on. If this isn't the right one, the install stops: the version
      // already here stays as it is, and the browser tries again on a later visit.
      const response = await fetch(fresh("index.html"));
      const page = await response.clone().text();
      const named = Array.from(page.matchAll(/(?:src|href)="\.\/(assets\/[^"]+)"/g), (match) => match[1]);
      if (!response.ok || named.length === 0 || !named.every((file) => FILES.includes(file))) {
        throw new Error("The page the site sent isn't this version's");
      }
      const cache = await caches.open(CACHE);
      await cache.addAll(FILES.filter((file) => file !== "index.html" && file !== NOT_FOUND).map(fresh));
      // Kept apart from the rest: a server may send this page with the status 404, which addAll would refuse.
      const notFound = await fetch(fresh(NOT_FOUND));
      if (!notFound.ok && notFound.status !== 404) throw new Error("The site didn't send its page for unknown addresses");
      await cache.put(inScope(NOT_FOUND), notFound);
      await cache.put(inScope("index.html"), response);
    })(),
  );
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
  // The site is one page (a tool is #/<id>), answered from the cache. Any other page's address, such as /circuits,
  // gets the page that GitHub Pages would send, which goes on to #/circuits.
  const { pathname } = new URL(request.url);
  const root = new URL(self.registration.scope).pathname;
  const home = pathname === root || pathname === `${root}index.html`;
  const lookup = request.mode === "navigate" ? inScope(home ? "index.html" : NOT_FOUND) : request;
  event.respondWith(
    caches
      .open(CACHE)
      // ignoreVary: a server's "Vary: Origin" would otherwise refuse the cached copy to a
      // module script's request, which carries an Origin the precache's request didn't.
      .then((cache) => cache.match(lookup, { ignoreSearch: true, ignoreVary: true }))
      .then((hit) => hit || fetch(request)),
  );
});
