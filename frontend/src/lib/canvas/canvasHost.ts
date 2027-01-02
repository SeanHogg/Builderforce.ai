/**
 * THE canvas's addresses — the library, its boards, the offline device shell and the
 * durable-project resolver. `CANVAS_ROUTE` is the ONE spelling of the canvas's base
 * route: every path below (and `lib/canvasLens.ts`, `lib/productHosts.ts`, the legacy
 * `/studio` redirects in `./legacyStudioRoutes.ts`) is built from it, so moving the canvas
 * to another URL is a one-line change here (`public/sw.js` keeps its own copy, see there).
 * Route building only: no browser state, no redirect policy.
 *
 * Import-light on purpose (one package leaf, no `src/` imports): it ships in the
 * middleware's Worker bundle and in the root layout's closure.
 */
import { isLocalId } from '@builderforce/local-first';

export const CANVAS_ROUTE = '/create';

export type RouteQuery = URLSearchParams | Readonly<Record<string, string | null | undefined>>;

/** `path` with `query` appended — a record's empty entries are dropped. */
export function routeWithQuery(path: string, query?: RouteQuery): string {
  const search = query instanceof URLSearchParams ? query : new URLSearchParams();
  if (!(query instanceof URLSearchParams)) {
    for (const [key, value] of Object.entries(query ?? {})) if (value) search.set(key, value);
  }
  const tail = search.toString();
  return tail ? `${path}?${tail}` : path;
}

/** True for the canvas library and every page under it (boards, entries, the device shell). */
export function isCanvasRoute(pathname: string | null | undefined): boolean {
  return pathname === CANVAS_ROUTE || (pathname ?? '').startsWith(`${CANVAS_ROUTE}/`);
}

/** The library's kind-filter query parameter, its value for apps (durable builds), and the one for every kind. */
export const CANVAS_LIBRARY_FILTER_PARAM = 'filter';
export const CANVAS_APPS_FILTER = 'build';
export const CANVAS_ALL_FILTER = 'all';

/** The canvas library, optionally filtered: `/create?filter=build`. */
export function canvasLibraryPath(query?: RouteQuery): string {
  return routeWithQuery(CANVAS_ROUTE, query);
}

/** All sessions, open: where a link that promises the library leads. `CANVAS_ROUTE` alone is the World, with the library closed. */
export const CANVAS_LIBRARY_PATH = canvasLibraryPath({ [CANVAS_LIBRARY_FILTER_PARAM]: CANVAS_ALL_FILTER });

/** The library narrowed to apps — where "open the builder" links land. */
export const CANVAS_APPS_LIBRARY_PATH = canvasLibraryPath({ [CANVAS_LIBRARY_FILTER_PARAM]: CANVAS_APPS_FILTER });

/** The entry that MINTS a new board (`/create/new`), optionally seeded (`?prompt=`, `?kit=`, `?room=`). */
export const CANVAS_NEW_ROUTE = `${CANVAS_ROUTE}/new`;
export function canvasNewPath(query?: RouteQuery): string {
  return routeWithQuery(CANVAS_NEW_ROUTE, query);
}

/** A board's page under a lens route (`<base>/<sessionId>`) — the ONE board-path builder; `canvasLensSessionPath` uses it too. */
export function boardPathUnder(base: string, sessionId: string, query?: RouteQuery): string {
  return routeWithQuery(`${base}/${encodeURIComponent(sessionId)}`, query);
}

/** A board's page on the canvas: `/create/<sessionId>`. */
export function canvasSessionPath(sessionId: string, query?: RouteQuery): string {
  return boardPathUnder(CANVAS_ROUTE, sessionId, query);
}

/** The first path segment under the canvas (`/create/<this>/…`), or null off the canvas. */
export function canvasSegmentOf(pathname: string): string | null {
  if (!pathname.startsWith(`${CANVAS_ROUTE}/`)) return null;
  return pathname.slice(CANVAS_ROUTE.length + 1).split('/')[0] || null;
}

/** The first characters of a guest board's legacy `local-<id>` page. */
export const CANVAS_LOCAL_SESSION_PREFIX = `${CANVAS_ROUTE}/local-`;

/** Invitation and share-link landings, which sit under the canvas but are not boards. */
export const CANVAS_INVITATION_ROUTE = `${CANVAS_ROUTE}/invitations`;
export const CANVAS_JOIN_ROUTE = `${CANVAS_ROUTE}/join`;
export const CANVAS_INVITATION_PREFIXES: readonly string[] = [`${CANVAS_INVITATION_ROUTE}/`, `${CANVAS_JOIN_ROUTE}/`];
export function canvasInvitationPath(token: string): string {
  return `${CANVAS_INVITATION_ROUTE}/${encodeURIComponent(token)}`;
}
export function canvasJoinPath(token: string): string {
  return `${CANVAS_JOIN_ROUTE}/${encodeURIComponent(token)}`;
}

/**
 * The static page that opens a board HELD ON THIS DEVICE with no server page behind it
 * (`?board=<id>`): the service worker precaches it and redirects an offline `/create/<id>`
 * to it (`public/sw.js` keeps its own copy of this route and of {@link isDeviceBoardId}).
 */
export const DEVICE_BOARD_ROUTE = `${CANVAS_ROUTE}/local`;
export const DEVICE_BOARD_PARAM = 'board';

/** A board id the device shell may open: a plain UUID (a legacy `local-<uuid>` is re-keyed first). */
export function isDeviceBoardId(value: string | null | undefined): value is string {
  return typeof value === 'string' && isLocalId(value);
}

/** The board opened from the device shell (`/create/local?board=<id>`). */
function deviceBoardPath(sessionId: string, query?: URLSearchParams): string {
  const search = new URLSearchParams(query);
  search.set(DEVICE_BOARD_PARAM, sessionId);
  return DEVICE_BOARD_ROUTE + '?' + search.toString();
}

/**
 * Where a link to a board should go: its server page while online, the device shell while
 * offline (a fresh `/create/<id>` URL has no cached page, the shell always does). The ONE
 * rule for every "open this board" link.
 */
export function canvasBoardHref(sessionId: string, online: boolean, query?: URLSearchParams): string {
  return online || !isDeviceBoardId(sessionId) ? canvasSessionPath(sessionId, query) : deviceBoardPath(sessionId, query);
}

/** Resolve a durable project to its session App panel: `/create/build/<id>`. */
export function canvasAppPath(projectRef: number | string, query?: string): string {
  return `${CANVAS_ROUTE}/build/${encodeURIComponent(projectRef)}${query ? `?${query}` : ''}`;
}
