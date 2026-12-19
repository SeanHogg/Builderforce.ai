/**
 * The checks a classified plan goes through before anyone is shown it — each one
 * turns a route that LOOKED convertible into one that is honestly not, rather than
 * letting it fail later.
 *
 *   dedupeRoutes          two routes on one handler (a name collision, or two server
 *                         routes that address the same handler route shape) — the
 *                         first keeps it, the rest are `unsupported: route-conflict` (M2)
 *   registrationOrderConflicts
 *                         a route the matcher would prefer over one the server registered
 *                         first (`route-conflict`, L6): the server never reached it there
 *   downgradeTakenCollections
 *                         a rule handler whose `srv-` collection already exists but was
 *                         not made by conversion goes to the agent (`collection-taken`, H1)
 *
 * `validateRuleRoute` (validateProposal.ts) is the third: every rule document is run
 * through the ingress parser and a contract run (M8).
 */

import { matchHandler, routeShape } from '../routeMatch';
import { collectionsUsedBy } from './collections';
import { conversionCollectionName } from '../../ide/collectionName';
import type { DetectedRoute } from './detectResult';
import { isPathPattern } from './detectHelpers';
import { handlerRouteFor } from './naming';
import type { ClassifiedRoute } from './types';

/**
 * The FIRST REGISTERED route keeps the handler; every later route that would share it is a
 * conflict. Round 7, M2: routes arrive sorted by path (`detectResult.inventoryOf`), so "first"
 * is the registration order. A route must precede every competitor to win. Comparing
 * each collision directly avoids treating unknown order as a sortable tie.
 */
export function dedupeRoutes(routes: readonly ClassifiedRoute[]): ClassifiedRoute[] {
  const groups = new Map<string, number[]>();
  const refused = new Set<number>();
  for (const [i, route] of routes.entries()) {
    const outcome = route.outcome;
    if (outcome.status === 'unsupported') continue;
    const shape = routeShape(handlerRouteFor(route.path) ?? route.path);
    for (const key of ['name:' + outcome.handlerName, route.method + ':' + shape]) {
      const group = groups.get(key) ?? [];
      for (const j of group) {
        const order = registeredFirst(route, routes[j]!);
        if (order >= 0) refused.add(i);
        if (order <= 0) refused.add(j);
      }
      group.push(i);
      groups.set(key, group);
    }
  }
  return routes.map((route, i) => (refused.has(i) ? { ...route, outcome: { status: 'unsupported', reason: 'route-conflict' } } : route));
}

/**
 * A path BOTH routes answer, or null when they never overlap: each segment the literal
 * one of the two, or a stand-in value where both are parameters.
 */
function overlapPath(a: string, b: string): string | null {
  const sa = a.split('/').filter(Boolean);
  const sb = b.split('/').filter(Boolean);
  if (sa.length !== sb.length) return null;
  const out: string[] = [];
  for (let i = 0; i < sa.length; i++) {
    const [x, y] = [sa[i]!, sb[i]!];
    const [px, py] = [x.startsWith(':'), y.startsWith(':')];
    if (!px && !py && x.toLowerCase() !== y.toLowerCase()) return null;
    out.push(!px ? x : !py ? y : 'x');
  }
  return `/${out.join('/')}`;
}

/**
 * True when a request to `path` can reach the terminal route at `terminal` — server paths,
 * full. A wildcard segment covers everything under the literal prefix before it (`/*`
 * covers every path, `/api/*` everything under `/api`); `:param` on either side matches
 * any one segment. A path that is not a literal (`(dynamic)`) covers nothing known.
 */
export function terminalCovers(terminal: string, path: string): boolean {
  if (!terminal.startsWith('/')) return false;
  const st = terminal.split('/').filter(Boolean);
  const sp = path.split('/').filter(Boolean);
  for (let i = 0; i < st.length; i++) {
    const t = st[i]!;
    if (isPathPattern(t)) return true;
    const p = sp[i];
    if (p === undefined) return false;
    // Express can embed parameters in a segment (item-:id). Treat that whole segment as variable.
    if (!t.includes(':') && !p.includes(':') && t.toLowerCase() !== p.toLowerCase()) return false;
  }
  return st.length === sp.length;
}

/** The method one request to both routes would carry, or null when no request reaches both. */
const sharedMethod = (a: string, b: string): string | null =>
  a === b ? a : a === 'ANY' ? b : b === 'ANY' ? a : null;

/** -1 when `a` is registered before `b`, 1 after, 0 when the order is not known. */
function registeredFirst(a: ClassifiedRoute, b: ClassifiedRoute): -1 | 0 | 1 {
  if (!a.order || !b.order) return a.file === b.file && a.line !== b.line ? (a.line < b.line ? -1 : 1) : 0;
  for (let i = 0; i < Math.min(a.order.length, b.order.length); i++) {
    const [[fa, at], [fb, bt]] = [a.order[i]!, b.order[i]!];
    if (fa !== fb) return 0;
    if (at !== bt) return at < bt ? -1 : 1;
  }
  return 0;
}

/**
 * Round 5, L6: a converted server must answer like the original. Express and Hono try
 * routes in REGISTRATION order — the first match wins — while the handler matcher
 * (`routeMatch`, also embedded in the self-hosted engine) ranks them: an exact route
 * beats a `:param` one. Where two converted routes overlap and the matcher would pick
 * the one the server registered LATER (`/todos/:id` before `/todos/new`: the server
 * answers `/todos/new` with `:id`), the later one is a `route-conflict` and is not
 * converted, so the earlier one answers as it did.
 *
 * Round 6, M2: the order is the MOUNT order (`ClassifiedRoute.order`), not the
 * declaration line — a router declared first but mounted second registers second. Where
 * the order is not known (the routes are first placed by steps in different files, or a
 * plan without orders across files), BOTH routes are refused: neither may answer for the other.
 *
 * Round 7, M1: a TERMINAL registration (`ClassifiedRoute.terminal`: a `use` fallback, or
 * `app.get('*', …)`) is never converted, but it still answers first on the real server.
 * It counts for ordering only: every converted route it covers (`terminalCovers`) that
 * registers after it — or in an unknown order — is dead on the server, so it is refused.
 */
export function registrationOrderConflicts(routes: readonly ClassifiedRoute[]): ClassifiedRoute[] {
  const live = routes.filter((r) => r.outcome.status !== 'unsupported');
  const refused = new Set<ClassifiedRoute>();
  const terminals = routes.filter((r) => r.terminal === true && r.outcome.status === 'unsupported');
  for (const t of terminals) {
    for (const r of live) {
      if (sharedMethod(t.method, r.method) !== null && terminalCovers(t.path, r.path) && registeredFirst(t, r) !== 1) refused.add(r);
    }
  }
  for (let i = 0; i < live.length; i++) {
    for (let j = i + 1; j < live.length; j++) {
      const [a, b] = [live[i]!, live[j]!];
      const [ra, rb] = [handlerRouteFor(a.path) ?? a.path, handlerRouteFor(b.path) ?? b.path];
      const method = sharedMethod(a.method, b.method);
      const path = method === null ? null : overlapPath(ra, rb);
      if (path === null || method === null) continue;
      const pick = matchHandler([{ name: 'a', route: ra, method: a.method }, { name: 'b', route: rb, method: b.method }] as never, path, method === 'ANY' ? 'GET' : method);
      if (!pick) continue;
      const [winner, other] = pick.name === 'a' ? [a, b] : [b, a];
      const first = registeredFirst(winner, other);
      if (first !== -1) refused.add(winner);
      if (first === 0) refused.add(other);
    }
  }
  return routes.map((route) => (refused.has(route) ? { ...route, outcome: { status: 'unsupported', reason: 'route-conflict' } } : route));
}

/** Two module-local arrays must never silently share storage, even after name normalization. */
export function ambiguousCollections(routes: readonly DetectedRoute[]): Set<string> {
  const seen = new Set<string>();
  const ambiguous = new Set<string>();
  const visited = new Set<string>();
  for (const { file, stores } of routes) {
    if (visited.has(file)) continue;
    visited.add(file);
    for (const store of stores) {
      const name = conversionCollectionName(store);
      if (!name) continue;
      if (seen.has(name)) ambiguous.add(name);
      seen.add(name);
    }
  }
  return ambiguous;
}

/** A rule cannot use another owner's collection or merge distinct in-memory stores. */
export function downgradeTakenCollections(
  routes: readonly ClassifiedRoute[], taken: ReadonlySet<string>, reason: 'collection-taken' | 'multiple-stores' = 'collection-taken',
): ClassifiedRoute[] {
  if (taken.size === 0) return [...routes];
  return routes.map((route) => {
    const outcome = route.outcome;
    if (outcome.status !== 'rule') return route;
    if (!collectionsUsedBy([outcome.document]).some((c) => taken.has(c.name))) return route;
    return { ...route, outcome: { status: 'needsAgent', reason, handlerName: outcome.handlerName, sample: outcome.sample } };
  });
}
