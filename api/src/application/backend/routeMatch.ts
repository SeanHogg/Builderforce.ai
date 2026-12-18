/**
 * Which handler answers a request — exact routes first, then `:param` routes.
 *
 * Moved out of `handlerSpec.ts` when handlers learned route parameters (HOST-G015):
 * a hand-written Express or Hono server addresses a record as `/todos/:id`, and
 * converting it into canvas handlers needs the same address to keep working.
 *
 * ── PRECEDENCE ──────────────────────────────────────────────────────────────
 *   1. An EXACT route beats any param route, so `GET /todos/new` is never
 *      swallowed by `GET /todos/:id` — the order of the files cannot decide it.
 *   2. Among param routes, the one with more literal segments wins, then the
 *      route string, so the answer is deterministic.
 *   3. Within one route, a handler naming the method beats an `ANY` handler.
 * A route whose handlers claim neither the method nor `ANY` does not block a
 * later route: `POST /todos/new` does not stop `GET /todos/:id` answering a GET.
 * Two routes of the same SHAPE (`/todos/:id`, `/todos/:todoid`) can never both be
 * saved (`saveHandler` compares {@link routeShape}), so rule 2 never has to pick
 * between them.
 * A converted server keeps its own (registration) order: where it differs from these
 * rules, the route it never reached is not converted (`serverConversion/planChecks`).
 *
 * ── CASE ────────────────────────────────────────────────────────────────────
 * Stored routes are lowercase (`normalizeRoute`), so a parameter NAME is lowercase
 * too (`/todos/:todoId` binds `params.todoid`). Literal segments compare
 * case-insensitively; a parameter VALUE keeps the case the caller sent, because
 * `/files/ReadMe.md` and `/files/readme.md` are different records.
 *
 * ── ONE SOURCE, TWO RUNTIMES ────────────────────────────────────────────────
 * The matcher is written as one self-contained factory, {@link createRouteMatcher},
 * that references nothing outside its own body. The platform calls it here; the
 * self-hosted engine (`adapters/handlerEngineData.ts`) embeds its SOURCE TEXT, so a
 * backend exported to a customer's cloud matches routes with this exact code and
 * never a hand-written copy that could drift.
 */

import type { HandlerSpec } from './handlerSpec';

export interface HandlerMatch {
  spec: HandlerSpec;
  /** Values of the route's `:param` segments, by (lowercase) name. Empty for an exact route. */
  params: Record<string, string>;
}

/** The structural slice of a handler spec the matcher reads. */
interface Routed {
  route: string;
  method: string;
}

/**
 * Build the matcher. SELF-CONTAINED ON PURPOSE: its source text is emitted into the
 * generated engine, so it may use only its parameters, its own locals and standard
 * globals. Types are erased by the bundler before the text is read.
 */
export function createRouteMatcher() {
  /** A parameter segment: `:name`, the name a template identifier. */
  const PARAM_SEGMENT_RE = /^:([a-z_][a-z0-9_]{0,31})$/;
  const segmentsOf = (route: string): string[] => route.split('/').filter(Boolean);
  const isParam = (segment: string): boolean => PARAM_SEGMENT_RE.test(segment);

  const decodeSegment = (raw: string): string => {
    try {
      return decodeURIComponent(raw);
    } catch {
      // A malformed escape is still a value the caller sent; keep it as sent.
      return raw;
    }
  };

  /** True when the route declares at least one `:param` segment. */
  const hasRouteParams = (route: string): boolean => segmentsOf(route).some(isParam);

  /** The route with every `:param` name erased: two routes of one shape answer the same paths. */
  const routeShape = (route: string): string =>
    `/${segmentsOf(route).map((s) => (isParam(s) ? ':' : s.toLowerCase())).join('/')}`;

  /** Match one route pattern against a path; null when it does not match, else the bound params. */
  const matchRoute = (pattern: string, path: string): Record<string, string> | null => {
    const want = segmentsOf(pattern);
    const got = segmentsOf(path);
    if (want.length !== got.length) return null;
    const params: Record<string, string> = {};
    for (let i = 0; i < want.length; i++) {
      const segment = want[i] as string;
      const value = got[i] as string;
      const param = PARAM_SEGMENT_RE.exec(segment);
      if (param) {
        params[param[1] as string] = decodeSegment(value);
        continue;
      }
      if (segment !== value.toLowerCase()) return null;
    }
    return params;
  };

  /** Literal segments in a route — the specificity a param route is ranked by. */
  const literalCount = (route: string): number => segmentsOf(route).filter((s) => !isParam(s)).length;

  const pickByMethod = <T extends Routed>(specs: readonly T[], method: string): T | null =>
    specs.find((s) => s.method === method) ?? specs.find((s) => s.method === 'ANY') ?? null;

  /** The handler for a request, with its bound route parameters. See the module comment. */
  const matchWithParams = <T extends Routed>(
    specs: readonly T[],
    path: string,
    method: string,
  ): { spec: T; params: Record<string, string> } | null => {
    const upper = method.toUpperCase();
    const lowered = (path.replace(/\/+$/, '') || '/').toLowerCase();

    const exact = pickByMethod(specs.filter((s) => s.route === lowered), upper);
    if (exact) return { spec: exact, params: {} };

    const byRoute = new Map<string, T[]>();
    for (const spec of specs) {
      if (!hasRouteParams(spec.route)) continue;
      const list = byRoute.get(spec.route) ?? [];
      list.push(spec);
      byRoute.set(spec.route, list);
    }
    const ranked = [...byRoute.keys()].sort(
      (a, b) => literalCount(b) - literalCount(a) || (a < b ? -1 : a > b ? 1 : 0),
    );
    for (const route of ranked) {
      const params = matchRoute(route, path);
      if (!params) continue;
      const spec = pickByMethod(byRoute.get(route) ?? [], upper);
      if (spec) return { spec, params };
    }
    return null;
  };

  return { hasRouteParams, routeShape, matchRoute, matchWithParams };
}

const matcher = createRouteMatcher();

/** `/todos/:id` and `/todos/:todoid` → `/todos/:` — the paths a route answers, without its param names. */
export const routeShape = matcher.routeShape;

/**
 * Match one route pattern against a request path. Null when it does not match;
 * otherwise the bound parameters (empty for a pattern with none).
 */
export const matchRoute = matcher.matchRoute;

/** The handler for a request, with its bound route parameters. */
export function matchHandlerWithParams(
  specs: readonly HandlerSpec[],
  path: string,
  method: string,
): HandlerMatch | null {
  return matcher.matchWithParams(specs, path, method);
}

/**
 * Pick the handler for a request — {@link matchHandlerWithParams} without the
 * parameters, for callers that only need to know WHICH handler answers.
 */
export function matchHandler(
  specs: readonly HandlerSpec[],
  route: string,
  method: string,
): HandlerSpec | null {
  return matchHandlerWithParams(specs, route, method)?.spec ?? null;
}
