/**
 * What `detect.ts` learns from one file (`FileFacts`), and how a route it found becomes
 * a `DetectedRoute`. Split out of the detector so the detector stays one readable pass.
 */

import { sha256Hex } from '../../../domain/shared/hash';
import type { HandlerMethod } from '../handlerSpec';
import { argsOf, lineOf, textOf, type AstNode } from './ast';
import type { GuardSource } from './detectGuards';
import { handlerRouteFor } from './naming';
import { isPathPattern, isVerb, registrationPaths, verbMethod, type SourceFile } from './detectHelpers';
import type { DetectedRoute } from './detectResult';
import type { BlockerKind, RegistrationOrder, ServerBlocker } from './types';

export interface Binding {
  kind: 'express-app' | 'express-router' | 'express-route' | 'hono';
  /** A Hono `basePath` or an Express `route('/p')` path, folded into every route of the binding. */
  basePath: string;
}

export interface FileFacts {
  file: SourceFile;
  bindings: Map<string, Binding>;
  /** Local name → binding key. */
  aliases: Map<string, string>;
  /**
   * `guards`: the source of the route's own middleware arguments, when it has any.
   * `terminal` (round 7, M1): its final function is this file's own and nothing in it hands
   * the request on — it answers every request it matches.
   */
  routes: Array<{
    key: string; method: HandlerMethod; call: AstNode; path: string | null; handler: AstNode | null;
    middleware: boolean; guards: GuardSource | null; terminal: boolean; opaqueOn?: true;
  }>;
  /**
   * `source`: what the child runs if it turns out to be middleware, not a router.
   * `at`: the offset its routes are registered at (the mount argument), or null for a
   * chained binding (`basePath`, `route('/p')`) whose routes keep their own order (M2).
   * `via`: how it was mounted — `chain` bindings are always resolved. `member`: the child
   * was named as `routes.todos`, so it is a sub-app, never middleware, if it cannot be resolved.
   * `middlewareOnly`: the child comes from a package (`session`, `rateLimit(…)`), so if it
   * resolves to no router it is middleware, not a router out of sight (round 7, M3).
   */
  mounts: Array<{
    parent: string; prefix: string; child: { local: string } | { key: string }; source: GuardSource;
    at: number | null; via: 'use' | 'route' | 'chain'; call: AstNode; member?: boolean; middlewareOnly?: true;
  }>;
  /**
   * Middleware on a binding: `use(mw)` applies under `prefix` (relative to the binding);
   * an `exact` one — a verb registration — only to routes its own path pattern matches (L2).
   */
  guards: Array<{ key: string; prefix: string; source: GuardSource; exact?: boolean }>;
  /**
   * Request handling on a binding that cannot be read: the binding handed to a function
   * that is not a known host (`registerRoutes(app)`), or a registration conversion does
   * not model (`app.on`, `app.options`, `app.head`, `app.param`). Each is listed as an
   * opaque route under `label`.
   */
  passedOut: Array<{ key: string; call: AstNode; label: string }>;
  /** Bindings this file serves (`listen`, `serve(app)`, `serve({ fetch: app.fetch })`). */
  served: Set<string>;
  /** `export default app` (or `export { app as default }`, `module.exports = app`): served too — unless another project file imports this one (H1). */
  exportedDefault: string | null;
  exports: Map<string, string>;
  /** Exported names that are functions — mounted with `use`, middleware, never a router (M3). */
  functionExports: Set<string>;
  /** `export { default as todos } from './todos'`: exported name → where it really lives. */
  reexports: Map<string, { file: string; name: string }>;
  /** `export * from './routes'`: files whose named exports this file passes on. */
  reexportAll: string[];
  imports: Map<string, { file: string; name: string }>;
  /** Locals imported from a workspace file detection did not read: unhashable (L3). */
  outside: Set<string>;
  /**
   * The file names a module whose target is unknown (an unresolved alias, a computed
   * `import()`), or mounts a child that resolves to nothing: something out of sight may
   * import or mount a served-looking module (round 7, H2).
   */
  unresolved: boolean;
  stores: Set<string>;
  blockedNames: Map<string, BlockerKind>;
  blockers: ServerBlocker[];
  opaque: AstNode | null;
}

/** Hono on() cannot convert by rule, but a terminal callback still wins in registration order. */
export function recordTerminalOn(facts: FileFacts, key: string, call: AstNode): boolean {
  const [verbs, paths] = argsOf(call);
  const methods = new Set<HandlerMethod>();
  for (const verb of registrationPaths(verbs)) {
    const method = verb?.toLowerCase();
    if (!method || method === '*' || method === 'any') methods.add('ANY');
    else if (isVerb(method)) methods.add(verbMethod(method));
  }
  const targets = registrationPaths(paths);
  if (!methods.size || targets.includes(null)) return false;
  for (const path of new Set(targets)) {
    for (const method of methods) {
      facts.routes.push({ key, method, call, path, handler: null, middleware: false, guards: null, terminal: true, opaqueOn: true });
    }
  }
  return true;
}

export interface DetectedAs {
  middleware: boolean;
  /** The source of every guard in front of the route (`detectGuards.guardClosure`). */
  guardText?: string;
  /** The short text of each guard in front of the route, for the approval panel (round 7). */
  guardLabels?: readonly string[];
  /** Where the server registers it, outermost first (M2). */
  order: RegistrationOrder;
  /** A guard in front of it runs code detection could not read or hash (L3). */
  unreadableGuard?: boolean;
}

export async function detected(
  f: FileFacts,
  framework: DetectedRoute['framework'],
  r: FileFacts['routes'][number],
  full: string,
  { middleware, guardText = '', guardLabels = [], order, unreadableGuard = false }: DetectedAs,
): Promise<DetectedRoute> {
  // Outside the API a literal on() has no ordering effect. Keep its single opaque label.
  if (r.opaqueOn && !isPathPattern(full) && !full.includes(':') && handlerRouteFor(full) === null) {
    return opaqueRoute(f, r.call, '(app.on \u2026)');
  }
  const pathIssue = r.opaqueOn ? 'opaque-entry' : r.path === null ? 'dynamic-path' : isPathPattern(full) ? 'path-pattern' : unreadableGuard ? 'opaque-entry' : null;
  const fnText = r.handler ? textOf(f.file.source, r.handler) : textOf(f.file.source, r.call);
  const separateHandler = r.handler && (r.handler.start < r.call.start || r.handler.end > r.call.end);
  const guardedSource = [textOf(f.file.source, r.call), separateHandler ? fnText : '', guardText].filter(Boolean).join('\n');
  return {
    method: r.method,
    path: full,
    params: full.split('/').filter((s) => s.startsWith(':')).map((s) => s.slice(1)),
    file: f.file.path,
    line: lineOf(f.file.source, r.call.start),
    // Middleware is part of what the route does: a changed guard — its registration OR the
    // function it runs, here or in the file it is imported from — is a changed route (L7).
    bodyHash: await sha256Hex(middleware ? guardedSource : fnText),
    framework,
    handler: r.handler,
    call: r.call,
    source: f.file.source,
    pathIssue,
    middleware,
    order,
    guards: [...new Set(guardLabels)],
    terminal: r.terminal,
    stores: f.stores,
    blockedNames: f.blockedNames,
  };
}

/** A placeholder route that says "this server has routes no one can read". */
export async function opaqueRoute(f: FileFacts, call: AstNode, label: string): Promise<DetectedRoute> {
  return {
    method: 'ANY', path: label, params: [], file: f.file.path, line: lineOf(f.file.source, call.start),
    bodyHash: await sha256Hex(textOf(f.file.source, call)), framework: 'express', handler: null, call,
    source: f.file.source, pathIssue: 'opaque-entry', middleware: false, order: [], guards: [], terminal: false,
    stores: f.stores, blockedNames: f.blockedNames,
  };
}
