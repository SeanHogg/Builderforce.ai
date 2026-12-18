/**
 * Which handler an inbound ingress request addresses — the route-params wiring of
 * `dispatchIngressRequest` (ingress.ts).
 *
 * Normalises the route the caller handed over, then resolves it against the
 * project's live handlers (exact routes first, then `:param` routes — see
 * routeMatch.ts) and, failing that, against the retired ones that only answer 410.
 * The bound `:param` values travel with the match so the dispatcher can hand them
 * to the handler's template scope.
 */

import type { HandlerSpec } from './handlerSpec';
import { matchHandler, matchHandlerWithParams, type HandlerMatch } from './routeMatch';

/** The request route in both forms the dispatcher needs. */
export interface IngressRoute {
  /** Trailing slashes trimmed, case as sent — what `:param` values are bound from. */
  rawRoute: string;
  /** `rawRoute` lowercased — what the request log and the retired-route match use. */
  route: string;
}

/** What a request's route resolved to. */
export type IngressRouteMatch =
  | { kind: 'handler'; match: HandlerMatch }
  /** No live handler, but a retired one claims the route — answered 410 Gone. */
  | { kind: 'retired' }
  | { kind: 'none' };

/** Normalise the route the caller passed (the path AFTER its own prefix). */
export function normaliseIngressRoute(route: string): IngressRoute {
  // Matched case-insensitively, but a `:param` VALUE keeps the case it was sent in.
  const rawRoute = route.replace(/\/+$/, '') || '/';
  return { rawRoute, route: rawRoute.toLowerCase() };
}

/**
 * Resolve the handler for `method` on this route, with its bound `:param` values.
 *
 * SEC-G021: the retired public proof consoles leaked requester / cohort contacts.
 * `loadHandlers` keeps them out of `specs` (so an export never carries them either);
 * here they are matched only so the caller can answer 410 Gone.
 */
export function resolveIngressHandler(
  specs: readonly HandlerSpec[],
  retired: readonly HandlerSpec[],
  path: IngressRoute,
  method: string,
): IngressRouteMatch {
  const matched = matchHandlerWithParams(specs, path.rawRoute, method);
  if (matched) return { kind: 'handler', match: matched };
  if (matchHandler(retired, path.route, method)) return { kind: 'retired' };
  return { kind: 'none' };
}
