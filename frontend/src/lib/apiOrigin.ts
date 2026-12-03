/**
 * THE API ORIGIN — the one place `https://api.builderforce.ai` is spelled.
 *
 * `auth.ts` (the session transport), `publicApi.ts` (the uncredentialed server
 * read) and the screens that print the origin for a person to paste into their
 * own code all used to carry their own copy of this expression, and three of them
 * had dropped the environment override and hard-coded production. A deployment
 * pointed at a staging API then showed people a production URL to call.
 *
 * `check-api-transport` fails any other file that spells the literal.
 */
import { BUILDERFORCE_API_ORIGIN, resolvePlatformBaseUrl } from '@builderforce/device-auth';

export const PRODUCTION_API_ORIGIN = BUILDERFORCE_API_ORIGIN;

/** The dev server's own address when nothing says otherwise: where a server-side render reaches its own `/gateway`. */
const DEV_SERVER_PORT = 3000;

/** The origin a path-only API setting hangs off: the page's, in a browser; the app's own address on the server. */
function pageOrigin(): string {
  if (typeof window !== 'undefined') return window.location.origin;
  const app = process.env.NEXT_PUBLIC_APP_URL?.trim();
  return app && /^https?:\/\//.test(app) ? new URL(app).origin : `http://localhost:${process.env.PORT ?? DEV_SERVER_PORT}`;
}

/**
 * An API base setting as an absolute URL. An absolute setting is used as given; a
 * path (`/gateway`, the same-origin gateway a WebContainer preview serves the API
 * on) is made absolute against the page's own origin, so every caller — fetch,
 * `new URL`, the `http` → `ws` socket derivation — sees one shape.
 */
export function resolveApiBase(configured: string | undefined, fallback: string = PRODUCTION_API_ORIGIN, origin: () => string = pageOrigin): string {
  const base = resolvePlatformBaseUrl(configured, fallback);
  return base.startsWith('/') ? `${origin()}${base}` : base;
}

export const API_ORIGIN = resolveApiBase(process.env.NEXT_PUBLIC_AUTH_API_URL);
