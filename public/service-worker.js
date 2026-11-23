// TrailLedger service worker: lets the website open and show saved maps with no signal.
//
// - The whole app (page, scripts, map worker, images) is saved when this worker
//   installs. `npm run build:web` stamps the file list and a build id in below, so
//   every deploy installs a fresh copy and removes the old one.
// - Map files saved with "Save map offline" (Cache Storage, written by the page in
//   src/lib/offline-download.web.ts) are served from the device first.
// - Account and data requests (/auth, /rest, /storage, ...) always go to the network.

const BUILD = /*BUILD*/'dev';
const APP_FILES = /*APP_FILES*/[];
const TILE_CACHE = 'trailledger-tiles-v1';
const APP_CACHE = `trailledger-app-${BUILD}`;
const API = /^\/(auth|rest|storage|realtime|functions|graphql|pg)\//;
/** How long to wait for the network before using the saved copy of the page. */
const NAV_TIMEOUT_MS = 4000;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(APP_CACHE)
      .then((cache) => cache.addAll(['/', ...APP_FILES]))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) =>
        Promise.all(
          names.filter((n) => n.startsWith('trailledger-app-') && n !== APP_CACHE).map((n) => caches.delete(n)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);

  if (url.origin !== self.location.origin) {
    // Map tiles, fonts and sprites: a saved copy if there is one, otherwise the network.
    event.respondWith(fromTileCache(request));
    return;
  }
  if (API.test(url.pathname)) return;

  if (request.mode === 'navigate') {
    event.respondWith(pageWithFallback(request));
    return;
  }
  event.respondWith(appFile(request));
});

async function fromTileCache(request) {
  const cache = await caches.open(TILE_CACHE);
  const saved = await cache.match(request.url);
  return saved ?? fetch(request);
}

/** Network first (fresh app after updates), but don't make people wait in the woods. */
async function pageWithFallback(request) {
  const cache = await caches.open(APP_CACHE);
  const network = fetch(request).then((response) => {
    // Every route serves the same single-page app, so one saved copy covers them all.
    if (response.ok) cache.put('/', response.clone());
    return response;
  });
  const timeout = new Promise((resolve) => setTimeout(resolve, NAV_TIMEOUT_MS));
  try {
    const first = await Promise.race([network, timeout]);
    if (first) return first;
    const saved = await cache.match('/');
    return saved ?? network;
  } catch {
    const saved = await cache.match('/');
    return saved ?? Response.error();
  }
}

/** App files from this build are saved; anything else is fetched (and kept as a fallback). */
async function appFile(request) {
  const cache = await caches.open(APP_CACHE);
  // The map worker is requested with a ?v= version; the saved copy is under its bare path.
  const saved = (await cache.match(request)) ?? (await cache.match(request, { ignoreSearch: true }));
  if (saved) return saved;
  const response = await fetch(request);
  if (response.ok) cache.put(request, response.clone());
  return response;
}
