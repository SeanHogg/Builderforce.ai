/** Links from the Studio landing page to workspaces and the offline device shell. */
import { isLocalId } from '@builderforce/local-first';
import { canvasLensSessionPath } from '../canvasLens';

export const STUDIO_ROUTE = '/studio';

export function studioSessionPath(sessionId: string): string {
  return canvasLensSessionPath('canvas', sessionId);
}

/**
 * The static page that opens a board HELD ON THIS DEVICE with no server page behind it
 * (`?board=<id>`): the service worker precaches it and redirects an offline `/studio/<id>`
 * to it (`public/sw.js` keeps its own copy of this route and of {@link isDeviceBoardId}).
 */
export const DEVICE_BOARD_ROUTE = `${STUDIO_ROUTE}/local`;
export const DEVICE_BOARD_PARAM = 'board';

/** A board id the device shell may open: a plain UUID (a legacy `local-<uuid>` is re-keyed first). */
export function isDeviceBoardId(value: string | null | undefined): value is string {
  return typeof value === 'string' && isLocalId(value);
}

/** The board opened from the device shell (`/studio/local?board=<id>`). */
export function deviceBoardPath(sessionId: string, query?: URLSearchParams): string {
  const search = new URLSearchParams(query);
  search.set(DEVICE_BOARD_PARAM, sessionId);
  return DEVICE_BOARD_ROUTE + '?' + search.toString();
}

/**
 * Where a link to a board should go: its server page while online, the device shell while
 * offline (a fresh `/studio/<id>` URL has no cached page, the shell always does). The ONE
 * rule for every "open this board" link.
 */
export function studioBoardHref(sessionId: string, online: boolean, query?: URLSearchParams): string {
  return online || !isDeviceBoardId(sessionId) ? canvasLensSessionPath('canvas', sessionId, query) : deviceBoardPath(sessionId, query);
}

/** True unless the browser says it is offline (server rendering and unknown count as online). */
export function isBrowserOnline(): boolean {
  return typeof navigator === 'undefined' || navigator.onLine !== false;
}

/** Resolve a durable project to its session App panel. */
export function canvasAppPath(projectRef: number | string, query?: string): string {
  return `/create/build/${encodeURIComponent(projectRef)}${query ? `?${query}` : ''}`;
}
