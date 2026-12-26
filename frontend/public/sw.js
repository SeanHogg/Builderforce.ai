/**
 * Builderforce.ai Service Worker
 *
 * Strategy:
 *   - API calls (/api/*): network-only, never cached
 *   - Navigation (HTML): network-first with offline fallback
 *   - Offline-capable routes (OFFLINE_CAPABLE_ROUTES, e.g. /create/*): HTML and RSC
 *     payloads network-first with a runtime copy of the last good response, so a
 *     previously visited route loads with no network
 *   - Static assets (JS/CSS/images, incl. hashed /_next/static): race cache and network.
 *     Every Cache Storage lookup is bounded (CACHE_LOOKUP_TIMEOUT_MS) and a lookup
 *     that stalls counts as a miss, so a hung Cache Storage can never hold a chunk
 *     past the network. Only a real asset is stored (see isCacheableStatic: a
 *     text/plain or text/html 200 for a /_next/static URL is the host's "Not Found"
 *     body, not a script). A network failure with no copy is a network error, so
 *     the loader fails fast and chunk recovery runs.
 *
 * Update flow:
 *   1. On deploy, scripts/stamp-sw-version.js rewrites BUILD_VERSION below with a
 *      unique per-build token → this file's bytes change → browser detects a new SW
 *   2. New SW installs but waits (does not self.skipWaiting())
 *   3. PwaUpdateBanner detects the waiting SW and shows the update toast
 *   4. User clicks "Update now" → banner posts SKIP_WAITING → SW activates
 *   5. Page reloads with the new version
 *
 * NOTE: __BUILD_VERSION__ is a literal placeholder. It is replaced at deploy time
 * (cf-build) so the SW byte content differs per build — without this the file is
 * byte-identical across deploys and the browser never surfaces an update.
 */

const BUILD_VERSION = '__BUILD_VERSION__';
const CACHE_PREFIX = 'bf-';
const SHELL_CACHE = CACHE_PREFIX + 'shell-' + BUILD_VERSION;
const STATIC_CACHE = CACHE_PREFIX + 'static-' + BUILD_VERSION;
// Last good HTML / RSC payload of each visited offline-capable route. Separate
// caches because an HTML document and a flight payload can share one URL.
const PAGES_CACHE = CACHE_PREFIX + 'pages-' + BUILD_VERSION;
const RSC_CACHE = CACHE_PREFIX + 'rsc-' + BUILD_VERSION;
const CURRENT_CACHES = [SHELL_CACHE, STATIC_CACHE, PAGES_CACHE, RSC_CACHE];

// THE allow-list of routes that keep working offline once visited. A route opts
// in by being listed here (`/create` covers `/create` and `/create/*`). Only the
// device-board shell below is precached, and `/create/new` is warmed once a board
// is opened: the contract is otherwise runtime caching after a first online visit.
const OFFLINE_CAPABLE_ROUTES = ['/create'];

function isOfflineCapable(pathname) {
  return OFFLINE_CAPABLE_ROUTES.some((r) => pathname === r || pathname.startsWith(r + '/')) || DEVICE_BOARD_PATH.test(pathname);
}

// A board held on this device has no server page until it syncs, and a board
// never opened here has no cached `/create/<id>` page. One static shell
// (`/create/local`, which reads `?board=<id>`) opens any held board offline: it
// is precached, kept under its BARE path (one entry for every `?board=`), and a
// `/create/<uuid>` navigation that has no cached page is redirected to it. These
// spellings mirror `CANVAS_ROUTE` / `DEVICE_BOARD_ROUTE` in `lib/canvas/canvasHost.ts`
// (a service worker cannot import app modules); `serviceWorkerOffline.test.ts` pins them.
const DEVICE_BOARD_SHELL = '/create/local';
const DEVICE_BOARD_PATH = /^\/create\/(?:local-)?([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/?$/i;
// A board bookmarked under the retired Studio route (`/studio/<uuid>`, `/studio/local-<uuid>`).
// Online the server answers it with a permanent redirect to the canvas; offline there is no
// server, so it opens on the same device shell — an old bookmark keeps working with no network.
// Never cached: `/studio` is not an offline-capable route, only a door to one.
const LEGACY_STUDIO_BOARD_PATH = /^\/studio\/(?:local-)?([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/?$/i;
const LEGACY_STUDIO_ROUTE = '/studio';

function isLegacyStudioPath(pathname) {
  return pathname === LEGACY_STUDIO_ROUTE || pathname.startsWith(LEGACY_STUDIO_ROUTE + '/');
}

// The shell, when it is cached, as a same-origin redirect to a FIXED path with a
// regex-constrained id; otherwise `otherwise()` (the offline page, or the server's 5xx).
function deviceBoardFallback(url, board, otherwise) {
  const destination = new URL(DEVICE_BOARD_SHELL, self.location.origin);
  destination.search = url.search;
  destination.searchParams.set('board', board[1].toLowerCase());
  destination.searchParams.delete('lens');
  return caches.open(PAGES_CACHE)
    .then((cache) => cache.match(DEVICE_BOARD_SHELL))
    .then((shell) => (shell
      ? Response.redirect(destination.href, 302)
      : otherwise()));
}

// Next's client-side navigation fetches a flight payload, not HTML.
function isRscRequest(request, url) {
  return request.headers.get('RSC') === '1' || url.searchParams.has('_rsc');
}

// Network-first with a runtime copy of the last good response. The REAL Response
// is cached (clone), so the COOP/COEP headers middleware sets on /create/* come
// back verbatim when served from cache. Redirected responses are never stored
// (a redirected response can't answer a navigation); a 5xx answers from cache
// when there is one (platform outage), else `onServerError(res)` (default: the 5xx
// itself). `cacheKey` is the entry the response is stored and matched under.
function networkFirstWithCache(request, cacheName, fallback, cacheKey = request, onServerError = (res) => res) {
  // Opening the cache never gates the network fetch: the fetch starts first and the
  // cache is only consulted for a copy afterwards (bounded, a stall is a miss).
  const notKept = (error) => reportNotKept(new URL(cacheKey.url ?? cacheKey, self.location.origin).pathname, error);
  // A cache that cannot be opened is said once, here: after it there is no cache to read or to write.
  const opened = caches.open(cacheName).catch(notKept);
  const lookup = () => withinMs(opened.then((cache) => cache?.match(cacheKey)), CACHE_LOOKUP_TIMEOUT_MS, undefined);
  return fetch(request).then(
    (res) => {
      if (res.ok && !res.redirected) {
        const copy = res.clone();
        // Fire-and-forget; a failed write (quota, stalled storage) must not fail the response.
        opened.then((cache) => cache?.put(cacheKey, copy)).catch(notKept);
        return res;
      }
      if (res.status >= 500) {
        return lookup().then((hit) => hit ?? onServerError(res));
      }
      return res;
    },
    () => lookup().then((hit) => hit ?? fallback())
  );
}

// A Cache Storage lookup that has not settled within this long counts as a miss.
// This origin also writes 32 MB wasm and page/RSC copies into Cache Storage, which
// can stall reads; without a bound a stalled lookup holds every /_next/static chunk
// until webpack's own 120s load timeout.
const CACHE_LOOKUP_TIMEOUT_MS = 2000;

// Resolve with `promise`'s value, or `fallback` when it rejects or has not settled in `ms`.
function withinMs(promise, ms, fallback) {
  // Always present in a real service worker; absent only in minimal test globals, where the lookup is unbounded.
  if (typeof setTimeout !== 'function') return Promise.resolve(promise).catch(() => fallback);
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(fallback), ms);
    Promise.resolve(promise).then(
      (value) => { clearTimeout(timer); resolve(value); },
      () => { clearTimeout(timer); resolve(fallback); },
    );
  });
}

// What may be stored in STATIC_CACHE. A MISSING /_next/static file is answered by
// the host with HTTP 200, text/plain "Not Found"; caching that would pin a junk
// "script" under a removed chunk's URL for the life of the cache. A redirected
// response is never stored either: it would pin the redirect's destination under
// the source URL, so a moved route kept answering from cache after it moved again.
function isCacheableStatic(url, res) {
  if (!res.ok || res.redirected) return false;
  if (!url.pathname.startsWith('/_next/static/')) return true;
  return !/^\s*(text\/plain|text\/html)/i.test(res.headers.get('content-type') || '');
}

// Race static storage against the network. Only shell assets need a precache lookup.
async function staticAsset(request, url) {
  if (PRECACHE_URLS.includes(url.pathname)) {
    const precached = await withinMs(caches.match(request, { cacheName: SHELL_CACHE }), CACHE_LOOKUP_TIMEOUT_MS, undefined);
    if (precached) return precached;
  }

  const staticCache = withinMs(caches.open(STATIC_CACHE), CACHE_LOOKUP_TIMEOUT_MS, null);
  const networkFetch = fetch(request).then((res) => {
    if (isCacheableStatic(url, res)) {
      const copy = res.clone();
      // Fire-and-forget; a failed write must not fail the response.
      staticCache.then((cache) => cache && cache.put(request, copy)).catch((error) => reportNotKept(url.pathname, error));
    }
    return res;
  }).catch(() => null);

  const lookup = staticCache.then((cache) => (cache ? withinMs(cache.match(request), CACHE_LOOKUP_TIMEOUT_MS, undefined) : undefined));
  // A usable response wins immediately. A failed download still gets the offline copy.
  const first = await Promise.race([lookup, networkFetch]);
  if (first && isCacheableStatic(url, first)) return first;
  const cached = await lookup;
  // No copy and no network: a network error (not a synthesized 404) so the loader fails fast.
  return cached ?? (await networkFetch) ?? Response.error();
}

function offlinePage() {
  return caches.match('/offline.html', { cacheName: SHELL_CACHE })
    .then((r) => r ?? new Response('', { status: 503 }));
}

const PRECACHE_URLS = [
  '/offline.html',
  '/offline.js',
  '/manifest.json',
  '/icon-192.png',
  '/agentHost.png',
];

/** Hold one script or style, unless a usable copy is held. A missing one is answered with 200 "Not Found": that is a failure, never a copy. */
async function keepAsset(staticCache, path, init) {
  const url = new URL(path, self.location.origin);
  const held = await staticCache.match(path);
  if (held && isCacheableStatic(url, held)) return;
  const response = await fetch(new Request(url, init));
  if (!isCacheableStatic(url, response)) throw new Error(path + ' is not a usable asset (' + response.status + ')');
  await staticCache.put(path, response);
}

/** Keep a page with no network: its HTML, and the scripts and styles that HTML names. A page whose assets are not all usable is not kept. */
async function precachePage(path, init) {
  const request = new Request(new URL(path, self.location.origin), init);
  const response = await fetch(request);
  if (!response.ok || response.redirected) return;
  const html = await response.clone().text();
  const assets = [...new Set(Array.from(html.matchAll(/(?:src|href)="(\/_next\/static\/[^"?#]+)"/g), (match) => match[1]))];
  const staticCache = await caches.open(STATIC_CACHE);
  await Promise.all(assets.map((asset) => keepAsset(staticCache, asset, init)));
  const pages = await caches.open(PAGES_CACHE);
  await pages.put(request, response);
}

// "New app" (`/create/new`) makes a board on this device, so it can work with no network. Not precached at install (a visitor who
// never opens the Canvas does not pay for it): the first board opened online warms it, once per version. It shares all but about
// 0.2 MB of its 2 MB with the board's own page.
const NEW_BOARD_PAGE = '/create/new';
let newBoardWarmed;

/** Best effort: the page is kept at a later visit instead, but a failure is never silent. */
function reportNotKept(path, error) {
  console.warn('[sw] ' + path + ' was not kept for offline use', error);
}

function warmNewBoardPage() {
  newBoardWarmed ??= caches.open(PAGES_CACHE)
    .then((pages) => pages.match(NEW_BOARD_PAGE))
    .then((held) => (held ? undefined : precachePage(NEW_BOARD_PAGE, { priority: 'low' })))
    .catch((error) => {
      // Best effort, and tried again at the next board opened.
      newBoardWarmed = undefined;
      reportNotKept(NEW_BOARD_PAGE, error);
    });
  return newBoardWarmed;
}

/** After the board's own page has answered, so the warm never holds it back. */
function warmAfterBoard(event, answer) {
  // Always present in a real service worker; absent only in minimal test globals.
  event.waitUntil?.(answer.then(warmNewBoardPage, () => undefined));
}

// ---------------------------------------------------------------------------
// Install — precache core assets, do NOT self.skipWaiting
// ---------------------------------------------------------------------------
self.addEventListener('install', (event) => {
  event.waitUntil(
    Promise.all([
      caches.open(SHELL_CACHE)
        .then((cache) => cache.addAll(PRECACHE_URLS).catch((error) => reportNotKept(PRECACHE_URLS.join(', '), error))),
      // Best effort: a failed shell fetch must not fail the install (it is cached again on the first visit).
      // A device's first offline board open needs the shell's own route chunk as well as its HTML.
      precachePage(DEVICE_BOARD_SHELL).catch((error) => reportNotKept(DEVICE_BOARD_SHELL, error)),
    ])
    // Intentionally no self.skipWaiting() — let the update banner drive activation
  );
});

// ---------------------------------------------------------------------------
// Activate — delete old cache versions, claim all clients
// ---------------------------------------------------------------------------
self.addEventListener('activate', (event) => {
  const cleanup = caches.keys().then((keys) => Promise.all(
    keys.filter((key) => key.startsWith(CACHE_PREFIX) && !CURRENT_CACHES.includes(key))
      .map((key) => caches.delete(key))
  ));
  event.waitUntil(Promise.all([self.clients.claim(), withinMs(cleanup, CACHE_LOOKUP_TIMEOUT_MS, undefined)]));
});

// ---------------------------------------------------------------------------
// Fetch
// ---------------------------------------------------------------------------
self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  // Only handle GET requests on the same origin
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;

  // API calls: always go to network, never cache
  if (url.pathname.startsWith('/api/')) return;

  // Offline-capable routes: RSC payloads, then HTML navigations, network-first
  // with a runtime copy. A cache miss offline: RSC fails the fetch (Next then
  // hard-navigates, which the navigation branch answers); HTML gets /offline.html.
  if (isOfflineCapable(url.pathname)) {
    const board = DEVICE_BOARD_PATH.exec(url.pathname);
    const isShell = url.pathname === DEVICE_BOARD_SHELL;
    // Both pages read their query in the browser (`window.location`), and the server only echoes it back, so one copy under
    // the bare path answers `?board=`, `?kit=` and `?prompt=` alike.
    const bareKey = isShell || url.pathname === NEW_BOARD_PAGE;
    if (isRscRequest(request, url)) {
      const answer = networkFirstWithCache(request, RSC_CACHE, () => Response.error());
      event.respondWith(answer);
      // A link to a board that is only on screen is prefetched: nobody has opened it.
      if ((board || isShell) && request.headers.get('Next-Router-Prefetch') !== '1') warmAfterBoard(event, answer);
      return;
    }
    if (request.mode === 'navigate') {
      const answer = networkFirstWithCache(
        request,
        PAGES_CACHE,
        board ? () => deviceBoardFallback(url, board, offlinePage) : offlinePage,
        bareKey ? new Request(url.origin + url.pathname) : request,
        board ? (res) => deviceBoardFallback(url, board, () => res) : undefined,
      );
      event.respondWith(answer);
      if (board || isShell) warmAfterBoard(event, answer);
      return;
    }
  }

  // A retired Studio board bookmark: the server's redirect online, the device shell offline.
  const legacyBoard = request.mode === 'navigate' ? LEGACY_STUDIO_BOARD_PATH.exec(url.pathname) : null;
  if (legacyBoard) {
    event.respondWith(fetch(request).catch(() => deviceBoardFallback(url, legacyBoard, offlinePage)));
    return;
  }

  // Navigation (HTML pages): network-first
  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).catch(offlinePage));
    return;
  }

  // Any other retired Studio request (an RSC flight, a prefetch) goes straight to the network:
  // it is only ever a redirect, never an asset, so nothing under `/studio` is ever cached.
  if (isLegacyStudioPath(url.pathname)) return;

  // Static assets: cache-first, update cache in background
  event.respondWith(staticAsset(request, url));
});

// ---------------------------------------------------------------------------
// Message — handle SKIP_WAITING from PwaUpdateBanner
// ---------------------------------------------------------------------------
self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') {
    event.waitUntil(self.skipWaiting());
  }
});

// Push / notification handlers intentionally omitted: OS-level notifications are
// handled by the host platform (BurnRateOS.com), not by Builderforce.
