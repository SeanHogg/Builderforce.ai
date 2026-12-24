import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { VSCODE_WEBVIEW_SCHEME } from '@/lib/embed/embedTrust';
import { LOCALES, DEFAULT_LOCALE, LOCALE_COOKIE, type Locale } from '@/i18n/config';
import { isUnknownRootSlug, NOT_FOUND_REWRITE_PATH } from '@/lib/rootRoutes';
import { publicWebsitePageUrl } from '@/lib/publicApi';
import { websitePagePath } from '@/lib/websitePagePath';
import { isCanvasInvitationRoute } from '@/lib/shellRouting';
import { CANVAS_APPS_FILTER, CANVAS_LIBRARY_FILTER_PARAM, CANVAS_ROUTE, canvasAppPath } from '@/lib/canvas/canvasHost';
import { decodePathSegment, legacyStudioTarget } from '@/lib/canvas/legacyStudioRoutes';
import { productHostOf, productHostRedirect } from '@/lib/productHosts';
import { HSTS_HEADERS, isLocalHost, secureCanonicalRedirect } from '@/lib/secureTransport';
import { markLegacyCreationRoute } from '@/lib/canvas/legacyCreationRoute';
import { LOCAL_WORK_ROUTE, localWorkRouteLocale } from '@/lib/localFirst/localWorkRoute';

/**
 * Route protection rules:
 *
 * PUBLIC (no auth): /, /product, /pricing, /blog, /agents, /marketplace,
 *   /prompts, /login, /register.
 *
 * WEB-TOKEN required: /tenants (tenant selector → login when logged out).
 *
 * Feature routes (/dashboard, /create, /projects, /training, /tasks, /workforce,
 *   /chats, /brainstorm, /content-manager, /skills, /personas, /approvals,
 *   /security, /settings, /debug, …): when logged OUT we let the
 *   request through so the client renders a marketing teaser + login/CTA
 *   (RouteMarketing) rather than redirecting; signed-in-but-no-tenant → /tenants.
 */
// Cross-origin isolation for Canvas Builder workspaces: it is what gives the
// in-browser WASM runtimes (onnxruntime-web) SharedArrayBuffer and their threads.
// public/_headers + next.config.js set it for static/prerendered routes, but
// the Workers assets layer applies _headers ONLY to static assets, and OpenNext does
// NOT reliably emit next.config headers() for dynamically-rendered (SSR) routes, so
// the SSR canvas routes get it here. Scoped on purpose:
// blanket credentialless on /embed/* or auth-popup routes can break
// credentialed cross-origin frames. The preview itself runs on
// preview.builderforce.ai, whose documents opt into COEP, so it frames fine.
const COI_HEADERS: Record<string, string> = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'credentialless',
};
const PROTECTED_PATHS = [
  '/dashboard',
  '/ide',
  '/projects',
  '/training',
  '/tasks',
  '/workforce',
  '/contributors',
  '/brainstorm',
  '/content-manager',
  '/skills',
  '/personas',
  '/security',
  '/settings',
  '/sales',
  '/debug',
];

/**
 * The public marketing entry pages where first-visit locale detection runs — the
 * pages a stranger lands on from a search or a link, before any preference
 * cookie exists. These are the roots in `frontend/wrangler.toml`'s
 * `run_worker_first` (which must name each one explicitly, plus `/blog/*` and
 * `/compare/*` for their children): a page the assets binding serves directly
 * never reaches this middleware, so the cookie is only ever set where the Worker
 * is invoked.
 *
 * COST BOUND: one Worker invocation per view of these pages, never `true` (that
 * would bill every `_next/static/*` asset). The cookie is written only when
 * `NEXT_LOCALE` is absent (`ensureLocaleCookie`), so detection happens once per
 * visitor; later views still pass through the Worker but return unmodified.
 * Keep this list, the wrangler list and the `/…/:path*` matcher rows below in step.
 */
export const LOCALE_ENTRY_ROOTS = [
  'pricing', 'features', 'compare', 'blog', 'about', 'method', 'evermind', 'agents',
  'creation-canvas', 'demo', 'facts', 'product', 'tutorials', 'open-source', 'media',
  'book-demo', 'sell-builderforce', 'download',
] as const;

/**
 * Root segments middleware genuinely acts on. The `/:slug` matcher added for
 * the unknown-slug 404 check drags every public marketing path into the
 * Worker as a side effect; without this gate they would newly pick up the
 * locale `Set-Cookie` at the bottom of `middleware()`, which would make an
 * otherwise cacheable static page uncacheable. So a known root slug that is
 * not on this list leaves with exactly the response it had before. The
 * marketing entry pages (`LOCALE_ENTRY_ROOTS`) ARE on it, deliberately: they
 * take the first-visit locale cookie.
 */
const MIDDLEWARE_ROOT_SEGMENTS = new Set<string>([
  'embed', 'logs', 'timeline', 'observability', 'create', 'ide', 'tenants',
  ...PROTECTED_PATHS.map((p) => p.slice(1)),
  ...LOCALE_ENTRY_ROOTS,
]);

function withHeaders(res: NextResponse, headers: Record<string, string>): NextResponse {
  for (const [k, v] of Object.entries(headers)) res.headers.set(k, v);
  return res;
}

// First-visit locale detection: pick the best `Accept-Language` match from our
// supported set, defaulting to English. Only quality-ordered tags are honoured.
function detectLocale(acceptLanguage: string | null): Locale {
  if (!acceptLanguage) return DEFAULT_LOCALE;
  const tags = acceptLanguage
    .split(',')
    .map((part) => {
      const [tag, q] = part.trim().split(';q=');
      return { base: tag.split('-')[0].toLowerCase(), q: q ? parseFloat(q) : 1 };
    })
    .sort((a, b) => b.q - a.q);
  for (const { base } of tags) {
    if ((LOCALES as readonly string[]).includes(base)) return base as Locale;
  }
  return DEFAULT_LOCALE;
}

// Persist a detected locale on the response when the visitor has no preference
// cookie yet. The explicit LanguageSwitcher overwrites this client-side.
function ensureLocaleCookie(request: NextRequest, res: NextResponse): NextResponse {
  if (request.cookies.get(LOCALE_COOKIE)) return res;
  res.cookies.set(LOCALE_COOKIE, detectLocale(request.headers.get('accept-language')), {
    path: '/',
    maxAge: 60 * 60 * 24 * 365,
    sameSite: 'lax',
  });
  return res;
}

/**
 * Transport first, routing second. A plain-HTTP or `www.` request is sent to the
 * HTTPS apex before any rule below sees it (`lib/secureTransport.ts` for why —
 * an insecure page has no `crypto.randomUUID`, and the app crashed on it), and
 * every response served over HTTPS carries HSTS so the browser never asks over
 * HTTP again. Prerendered pages the Worker never sees get the same header from
 * `public/_headers`.
 */
export async function middleware(request: NextRequest) {
  const secureTarget = secureCanonicalRedirect(new URL(request.url), request.headers);
  if (secureTarget) return NextResponse.redirect(secureTarget, 301);
  // Past the redirect, every non-development request arrived over HTTPS.
  const res = await route(request);
  return isLocalHost(request.nextUrl.hostname) ? res : withHeaders(res, HSTS_HEADERS);
}

/**
 * HARD 404 for a missing published website page (`/w/<owner>/<path…>`), decided
 * before rendering starts for the same reason as `isUnknownRootSlug` below: a
 * `notFound()` thrown in the edge route can stream a 200. An invalid segment or owner,
 * or a page the API does not serve (unpublished included), rewrites to the hard-404
 * route; a published page passes straight through, untouched (no locale cookie, so the
 * page stays cacheable). Not a `/w` request: `null`, and `route` carries on.
 *
 * Only a definitive answer rewrites: an invalid path, the bare `/w`, or an HTTP 404 from
 * the API. Any other failure (5xx, timeout, network) passes through, so an API blip is
 * never cached as a 404 for a live page; the route's own `notFound()` is the backstop.
 */
async function websitePageGate(request: NextRequest): Promise<NextResponse | null> {
  const { pathname } = request.nextUrl;
  if (pathname !== '/w' && !pathname.startsWith('/w/')) return null;
  const notFound = () => {
    const url = request.nextUrl.clone();
    url.pathname = NOT_FOUND_REWRITE_PATH;
    return NextResponse.rewrite(url);
  };
  if (pathname === '/w') return notFound();
  const [owner = '', ...rest] = pathname.slice('/w/'.length).split('/');
  if (rest[rest.length - 1] === '') rest.pop(); // a trailing slash names the same page
  const pagePath = websitePagePath(rest);
  const target = pagePath === null ? null : publicWebsitePageUrl(owner, pagePath);
  if (target === null) return notFound();
  try {
    const response = await fetch(target, { signal: AbortSignal.timeout(3000) });
    if (response.status === 404) return notFound();
  } catch {
    // timeout / network: fall through to the route
  }
  return NextResponse.next();
}

async function route(request: NextRequest): Promise<NextResponse> {
  const { pathname } = request.nextUrl;

  // A product host (`spawn.`) sends its root to the product's route, and an apex-homed host
  // sends everything but its auth callbacks to the apex origin (see `lib/productHosts.ts` for
  // why a redirect, not a rewrite, and why one origin). A retired host (`studio.`, folded into
  // the canvas) redirects permanently, straight to where a retired `/studio` path now lives.
  const productTarget = productHostRedirect(request.nextUrl.hostname, pathname);
  if (productTarget) {
    const url = request.nextUrl.clone();
    url.pathname = legacyStudioTarget(productTarget.pathname) ?? productTarget.pathname;
    if (productTarget.hostname) url.hostname = productTarget.hostname;
    return NextResponse.redirect(url, productHostOf(request.nextUrl.hostname)?.permanent ? 301 : 307);
  }

  // Studio was folded into the canvas: every `/studio` URL is a PERMANENT redirect to its
  // canvas equivalent, query kept (`legacyStudioTarget`). Before the unknown-slug guard,
  // because `studio` no longer has a route directory.
  const studioTarget = legacyStudioTarget(pathname);
  if (studioTarget) {
    const url = request.nextUrl.clone();
    url.pathname = studioTarget;
    return NextResponse.redirect(url, 308);
  }

  // A locale-specific deep link uses the same standalone device work page.
  const workLocale = localWorkRouteLocale(pathname);
  if (workLocale) {
    const target = request.nextUrl.clone();
    target.pathname = LOCAL_WORK_ROUTE;
    const res = NextResponse.rewrite(target);
    res.cookies.set(LOCALE_COOKIE, workLocale, { path: '/', sameSite: 'lax' });
    return res;
  }

  // After the host redirect, so a redirected request spends no API fetch.
  const gated = await websitePageGate(request);
  if (gated) return gated;

  // The retired /ide root no longer has an app directory, so redirect it before
  // the unknown-slug guard. Deep links follow the same Creation Canvas path.
  if (pathname === '/ide' || pathname.startsWith('/ide/')) {
    const url = request.nextUrl.clone();
    if (pathname === '/ide' || pathname === '/ide/dashboard') {
      url.pathname = CANVAS_ROUTE;
      url.searchParams.set(CANVAS_LIBRARY_FILTER_PARAM, CANVAS_APPS_FILTER);
    } else {
      // The path segment arrives encoded and `canvasAppPath` encodes: decode once first (a
      // malformed escape lands on the library instead of throwing a 500).
      const projectRef = decodePathSegment(pathname.slice('/ide/'.length).split('/')[0] ?? '');
      url.pathname = projectRef ? canvasAppPath(projectRef) : CANVAS_ROUTE;
    }
    markLegacyCreationRoute(url.searchParams, '/ide');
    return NextResponse.redirect(url);
  }

  // HARD 404 for unknown root-level slugs. `app/[burnrateDomain]/page.tsx` is a
  // catch-all over the whole root level, so every mistyped URL on the site
  // reached it and got `notFound()` — a branded 404 BODY served with a 200
  // status, because the edge response has already streamed by the time the
  // throw propagates. The status has to be chosen before rendering starts, so
  // it is chosen here. `isUnknownRootSlug` consults the declared route matrix
  // (`lib/rootRoutes.ts`, asserted exhaustive against `src/app` by its test) and
  // answers true ONLY for a single-segment, dot-free, non-underscore path that
  // no route and no public destination claims; everything else falls straight
  // through to the rules below. The rewrite target has two segments and no
  // matching directory, so Next's router serves its own not-found (OpenNext runs
  // that same router) — the same branded body, with a real 404.
  if (isUnknownRootSlug(pathname)) {
    const url = request.nextUrl.clone();
    url.pathname = NOT_FOUND_REWRITE_PATH;
    return NextResponse.rewrite(url);
  }

  // A known root slug that middleware has no rule for: hand it back untouched.
  const rootSegment = pathname.slice(1);
  if (rootSegment && !rootSegment.includes('/') && !MIDDLEWARE_ROOT_SEGMENTS.has(rootSegment)) {
    return NextResponse.next();
  }

  // A board (`/create/<id>`, the device shell `/create/local`, the project resolver
  // `/create/build/<id>`) runs in-browser WASM. The app runtime itself does NOT need
  // isolation (it runs on the preview relay's origin, without SharedArrayBuffer), so Run
  // still works after a soft navigation in from a page that was not isolated; only the
  // in-page WASM threads would fall back. The bare library is not isolated.
  const needsCoi = (pathname.startsWith(`${CANVAS_ROUTE}/`) && !isCanvasInvitationRoute(pathname))
    // The Media lens (`/media/<sessionId>`) is the same board, so it needs the same isolation.
    || pathname.startsWith('/media/');

  // Embedded surfaces (/embed/*) are framed cross-origin by host apps (e.g.
  // BurnRateOS). They authenticate via postMessage (not cookies), so we must NOT
  // auth-redirect them, AND we must allow the configured hosts to frame them via
  // a `frame-ancestors` CSP (the single NEXT_PUBLIC_EMBED_ALLOWED_HOST_ORIGINS
  // allowlist also gates the client-side postMessage trust check in useEmbedFrame).
  if (pathname === '/embed' || pathname.startsWith('/embed/')) {
    const res = NextResponse.next();
    const allowed = (process.env.NEXT_PUBLIC_EMBED_ALLOWED_HOST_ORIGINS ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    // Also allow the BuilderForce VS Code extension (webviews load from a random
    // `vscode-webview://<guid>` origin) to frame /embed — trust the scheme, since the
    // embed is useless without the tenant token the extension hands it via postMessage.
    res.headers.set(
      'Content-Security-Policy',
      `frame-ancestors 'self' ${VSCODE_WEBVIEW_SCHEME} ${allowed.join(' ')}`.trim(),
    );
    res.headers.delete('X-Frame-Options');
    return res;
  }

  // Workspace logging is consolidated in Settings. Preserve old observability,
  // timeline, and audit-log deep links while sending each to the matching view.
  if (
    pathname === '/observability' || pathname.startsWith('/observability/') ||
    pathname === '/logs' || pathname.startsWith('/logs/') ||
    pathname === '/timeline' || pathname.startsWith('/timeline/')
  ) {
    const url = request.nextUrl.clone();
    url.pathname = '/settings';
    url.search = pathname === '/logs' || pathname.startsWith('/logs/')
      ? '?sub=logs&log=audit'
      : '?sub=logs';
    return NextResponse.redirect(url);
  }

  const webToken = request.cookies.get('bf_web_token')?.value;
  const tenantToken = request.cookies.get('bf_tenant_token')?.value;

  const toLogin = () => {
    const url = request.nextUrl.clone();
    url.pathname = '/login';
    url.searchParams.set('next', pathname);
    return NextResponse.redirect(url);
  };

  const toTenants = () => {
    const url = request.nextUrl.clone();
    url.pathname = '/tenants';
    url.searchParams.set('next', pathname);
    return NextResponse.redirect(url);
  };

  if (pathname.startsWith('/tenants')) {
    if (!webToken) return toLogin();
    return NextResponse.next();
  }

  const isProtected = PROTECTED_PATHS.some((p) => pathname === p || pathname.startsWith(p + '/'));

  if (isProtected) {
    // Logged out → DON'T redirect to login. Let the request through so the app
    // renders a per-route marketing teaser + login/CTA (ConditionalAppShell +
    // RouteMarketing), instead of bouncing the visitor or showing a blank gate.
    if (!webToken) return ensureLocaleCookie(request, needsCoi ? withHeaders(NextResponse.next(), COI_HEADERS) : NextResponse.next());
    // Signed in but no workspace selected → tenant picker.
    if (!tenantToken) return toTenants();
    return ensureLocaleCookie(request, needsCoi ? withHeaders(NextResponse.next(), COI_HEADERS) : NextResponse.next());
  }

  return ensureLocaleCookie(request, needsCoi ? withHeaders(NextResponse.next(), COI_HEADERS) : NextResponse.next());
}

export const config = {
  matcher: [
    // Every product host's root (redirected above — `lib/productHosts.ts`), and the
    // retired Studio route, which exists only as a permanent redirect to the canvas.
    '/',
    '/studio/:path*',
    // The Media lens's boards (`/media/<sessionId>`), for the same isolation headers.
    '/media/:path*',
    // Single root-level segment: the surface `[burnrateDomain]` catches, and the
    // only reason middleware sees marketing paths at all. Known segments fall
    // through untouched (see `isUnknownRootSlug`), so behaviour for every
    // existing route is unchanged.
    '/:slug',
    // The marketing entry pages' children (`LOCALE_ENTRY_ROOTS`) — a visitor can land
    // on a blog post or a comparison directly. Matchers must be static literals, so
    // these cannot be derived from the list above.
    // A path whose last segment has a file extension is a static asset (post art),
    // not a page, so it is excluded from the Worker (the wrangler list negates the same).
    '/blog/:path((?!.*\\.[A-Za-z0-9]+$).*)',
    '/compare/:path((?!.*\\.[A-Za-z0-9]+$).*)',
    // Published tenant website pages: middleware resolves existence before render so a
    // missing page is a real 404 (see `websitePageGate`).
    '/w',
    '/w/:path*',
    '/embed/:path*',
    '/logs/:path*',
    '/timeline/:path*',
    '/dashboard/:path*',
    '/create/:path*',
    '/ide',
    '/ide/:path*',
    '/tenants/:path*',
    '/projects/:path*',
    '/training/:path*',
    '/tasks/:path*',
    '/workforce/:path*',
    '/:locale/work/local',
    '/contributors/:path*',
    '/brainstorm/:path*',
    '/content-manager/:path*',
    '/skills/:path*',
    '/personas/:path*',
    '/security/:path*',
    '/settings/:path*',
    '/sales/:path*',
    '/observability/:path*',
    '/debug/:path*',
  ],
};
