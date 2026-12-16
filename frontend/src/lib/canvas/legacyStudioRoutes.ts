/**
 * Where a retired `/studio` URL now lives. Studio was folded into the canvas: its home is the
 * canvas library, its durable-project page is the canvas's project resolver, its offline device
 * shell and its session bookmarks are the canvas's own. The middleware answers each with a
 * PERMANENT redirect; this module only maps the path.
 *
 * A legacy guest bookmark (`/studio/local-<id>`) maps to `/create/local-<id>` unchanged: the
 * canvas page owns re-keying a `local-…` board (`legacyBoardId`), and it imports the device's
 * legacy board while it does — re-keying here would skip that import.
 *
 * Import-light on purpose: it ships in the middleware's Worker bundle.
 */
import { CANVAS_ROUTE, DEVICE_BOARD_ROUTE, canvasAppPath, canvasSessionPath } from './canvasHost';

const LEGACY_STUDIO_ROUTE = '/studio';

/** Segments that are path navigation, not names: re-encoded they stay `.`/`..` and climb out of the canvas. */
const DOT_SEGMENTS: ReadonlySet<string> = new Set(['.', '..']);

/**
 * One path segment, decoded; null when its escapes are malformed (`%E0%A4%A`), it is empty, or it
 * decodes to a dot segment (`%2E%2E` → `..`, which `/create/..` would resolve to `/`). Every
 * legacy redirect that re-addresses a segment through a canvas path builder (which encodes)
 * decodes it with this first, so nothing is encoded twice, nothing throws and nothing climbs.
 */
export function decodePathSegment(segment: string): string | null {
  if (!segment) return null;
  let decoded: string;
  try {
    decoded = decodeURIComponent(segment);
  } catch {
    // A malformed escape is a bad URL, not a server fault: the caller sends it to the library.
    return null;
  }
  return decoded && !DOT_SEGMENTS.has(decoded) ? decoded : null;
}

/**
 * The canvas path a retired `/studio` URL redirects to, or null for a path that is not one. Every
 * answer is a same-origin path under {@link CANVAS_ROUTE}: segments are decoded once and re-encoded
 * by the canvas's own path builders, so an encoded `//host` or a backslash cannot become an
 * off-site target, and anything malformed lands on the library.
 */
export function legacyStudioTarget(pathname: string): string | null {
  if (pathname !== LEGACY_STUDIO_ROUTE && !pathname.startsWith(`${LEGACY_STUDIO_ROUTE}/`)) return null;
  const rest = pathname.slice(LEGACY_STUDIO_ROUTE.length).replace(/^\/+|\/+$/g, '');
  if (rest === '') return CANVAS_ROUTE;
  const [first = '', second, ...more] = rest.split('/');
  if (first === 'project') {
    const projectRef = second !== undefined && more.length === 0 ? decodePathSegment(second) : null;
    return projectRef ? canvasAppPath(projectRef) : CANVAS_ROUTE;
  }
  if (first === 'local' && second === undefined) return DEVICE_BOARD_ROUTE;
  if (second !== undefined) return CANVAS_ROUTE;
  const board = decodePathSegment(first);
  return board ? canvasSessionPath(board) : CANVAS_ROUTE;
}
