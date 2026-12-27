/**
 * Detect a hand-written server in a project's source and inventory its routes.
 *
 * Reads the AST (oxc, through the `ParseProgram` port the API binds in
 * `runtime/oxcParse.ts`), never the text, so a comment that says `app.get(` is not a
 * route and `(app as Express).get(…)` is one. Deterministic: the same files give
 * the same inventory, which is what lets the result be cached by source hash.
 *
 *   Express  an app from `express()`, routers from `express.Router()` / `Router()`;
 *            `X.get|post|put|patch|delete|all('<literal>', …, handler)`, and
 *            `X.route('/p').get(h).post(h)`; a router mounted with
 *            `app.use('/prefix', router)` is folded in under its prefix — at every
 *            prefix it is mounted at — across files (`import router from './routes/todos'`).
 *   Hono     `new Hono()`, the same verbs, `.basePath('/api')`, `app.route('/p', sub)`,
 *            and chained `new Hono().get(…).post(…)`.
 *   Opaque   `export default { fetch }`, `http.createServer(…)`, or an app handed to a
 *            function that registers routes out of sight (`registerRoutes(app)`): a
 *            server, but with routes that cannot be read. Listed as an `opaque-entry`
 *            route so the panel says so instead of showing nothing.
 *
 * MIDDLEWARE IS NOT DROPPED: a route behind `requireAuth` converted from its final
 * function alone would publish a protected route as a public one. A route is marked
 * `middleware` (and goes to the agent) behind any guard argument, a `use(mw)` above it
 * or on a sibling router at its prefix, a verb call with a function taking `next` or one
 * this file cannot read (`app.all('/api/me', requireAuth)`), an app handed to an unknown
 * function (`setupAuth(app)`), or `app.param`. Where a guard applies and what source it
 * runs: `detectGuards.ts`. A local fallback taking no `next` guards nothing. Harmless
 * packages (body parsers, loggers, static, CORS) are ignored (`detectHelpers.ts`).
 * `app.on` (Hono), `options`, `head` and `param` are listed as opaque routes.
 *
 * ONLY WHAT THE SERVER SERVES IS TRUSTED (round 6, H1): a sub-app whose mount cannot be
 * resolved would otherwise become a root of its own, without its parent's guards. Routes
 * reachable from a trusted root are read as above; routes on any other root are
 * `middleware` — the agent, never a public rule — and a `route`/`use` child that cannot be
 * resolved is listed as an opaque route (round 7, M3: a `use` child too, unless it is a
 * package's middleware or a function the project exports). Round 7 (H2, H3):
 *   • SERVED is `listen`, a host call (`serve(app)`, `serve({ fetch: app.fetch })`,
 *     `Bun.serve(…)`), `export default { fetch: app.fetch }` — and the default export
 *     (`export default app`, `export { app as default }`) of a file nothing imports, but
 *     only while NOTHING in the project is unresolved (an unknown import target, a mount
 *     child that resolves to nothing): such a thing may import that very module.
 *   • Served roots are trusted. With none served, a project's ONLY root is trusted while
 *     nothing is unresolved; otherwise no root is — never "the first binding".
 *
 * Each route carries its registration ORDER (round 6, M2): the root, then the mount
 * argument and route call that place it, as `[file, offset]` steps (`planChecks`); each
 * call of a chain is its own step (round 7, L1, `registrationAt`).
 *
 * Blockers (ws / socket.io / `upgradeWebSocket`, `setInterval`, `child_process`, a
 * native `.node` module, a database driver) are reported from the server's files.
 * One file's pass: `detectFile.ts`.
 */

import type { ParseProgram } from '@builderforce/agent-tools/run-delta';
import { isNode, type AstNode } from './ast';
import { guardApplies, joinPath, registrationAt, type PathAlias, type SourceFile } from './detectHelpers';
import { detected, opaqueRoute, type Binding, type FileFacts } from './detectFacts';
import { analyzeFile } from './detectFile';
import { guardClosure, guardsUnderOf, type GuardSource, type PlacedGuard } from './detectGuards';
import type { RegistrationOrder, ServerFramework } from './types';
import { inventoryOf, type DetectedRoute, type DetectResult } from './detectResult';

export type { SourceFile } from './detectHelpers';
export type { DetectedRoute, DetectResult } from './detectResult';

/** Re-exports followed at most this deep (`export *` chains, barrels of barrels). */
const MAX_REEXPORT_DEPTH = 8;

export interface DetectOptions {
  /** Every OTHER workspace path, so a guard imported from a file detection did not read is known as such (L3). */
  listed?: ReadonlySet<string>;
  /** The project's tsconfig/jsconfig `paths` aliases (round 7, H2). */
  aliases?: readonly PathAlias[];
}

/** Inventory the project's server, or null when it has none. */
export async function detectServer(files: readonly SourceFile[], parse: ParseProgram, options: DetectOptions = {}): Promise<DetectResult | null> {
  const scope = { known: new Set(files.map((f) => f.path)), listed: options.listed ?? new Set<string>(), aliases: options.aliases ?? [] };
  const facts: FileFacts[] = [];
  // Framework-specific registrations on imported instances need the resolved export graph.
  const deferred = new Map<FileFacts, { program: AstNode; keys: Set<string> }>();
  for (const file of files) {
    const parsed = await parse(file.path, file.source);
    const program = isNode(parsed.program) ? parsed.program : null;
    if (!program) continue;
    const keys = new Set<string>();
    const f = analyzeFile(file, program, scope, (key) => { keys.add(key); return undefined; });
    facts.push(f);
    if (keys.size) deferred.set(f, { program, keys });
  }
  const byFile = new Map(facts.map((f) => [f.file.path, f]));

  /**
   * Follow `name` exported from `file` through re-exports and `export *`: `found` is asked
   * of each file on the way, and the first answer wins.
   */
  const followExport = <T>(file: string, name: string, depth: number, found: (target: FileFacts, name: string, depth: number) => T | null): T | null => {
    const target = byFile.get(file);
    if (!target || depth > MAX_REEXPORT_DEPTH) return null;
    const here = found(target, name, depth);
    if (here !== null) return here;
    const re = target.reexports.get(name);
    if (re) return followExport(re.file, re.name, depth + 1, found);
    if (name === 'default') return null; // `export *` never passes a default on
    for (const star of target.reexportAll) {
      const hit = followExport(star, name, depth + 1, found);
      if (hit !== null) return hit;
    }
    return null;
  };
  // Every binding gets a project-wide key: `<file>#<local key>`, following re-exports.
  const exportedKey = (file: string, name: string, depth: number): string | null =>
    followExport(file, name, depth, (target, at, d) => {
      const key = target.exports.get(at);
      return key ? global(target, key, d + 1) : null; // `const todos = t; export { todos }` names an import
    });
  /** The import `child` names is a function the project exports — middleware, never a router (M3). */
  const importsFunction = (f: FileFacts, child: { local: string } | { key: string }): boolean => {
    const local = 'local' in child ? child.local : child.key.startsWith('import:') ? child.key.slice('import:'.length) : null;
    const imported = local !== null ? f.imports.get(local) : undefined;
    return !!imported && followExport(imported.file, imported.name, 0, (target, at) => (target.functionExports.has(at) ? true : null)) === true;
  };
  function global(f: FileFacts, key: string, depth = 0): string | null {
    if (!key.startsWith('import:')) return `${f.file.path}#${key}`;
    const imported = f.imports.get(key.slice('import:'.length));
    return imported ? exportedKey(imported.file, imported.name, depth) : null;
  }
  const resolveChild = (f: FileFacts, child: { local: string } | { key: string }): string | null =>
    'key' in child ? global(f, child.key) : (f.aliases.has(child.local) ? global(f, f.aliases.get(child.local)!) : global(f, `import:${child.local}`));

  const bindings = new Map<string, Binding & { file: FileFacts }>();
  for (const f of facts) for (const [key, b] of f.bindings) bindings.set(`${f.file.path}#${key}`, { ...b, file: f });
  for (const [f, { program, keys }] of deferred) {
    const kind = (key: string) => bindings.get(global(f, key) ?? '')?.kind;
    if ([...keys].some(kind)) Object.assign(f, analyzeFile(f.file, program, scope, kind));
  }
  const registrations = new Map<string, Array<{ file: FileFacts; route: FileFacts['routes'][number] }>>();
  for (const file of facts) {
    for (const route of file.routes) {
      const key = global(file, route.key);
      if (!key) continue;
      const list = registrations.get(key) ?? [];
      list.push({ file, route });
      registrations.set(key, list);
    }
  }
  const children = new Map<string, Array<{ prefix: string; child: string; at: readonly [string, number] | null }>>();
  const guards = new Map<string, Array<{ prefix: string; source: GuardSource; exact?: boolean }>>();
  const addGuard = (key: string | null, guard: { prefix: string; source: GuardSource; exact?: boolean }) => {
    if (key) guards.set(key, [...(guards.get(key) ?? []), guard]);
  };
  const mounted = new Set<string>();
  /** `const app = new Hono().basePath('/api')`: serving `app` serves the `new Hono()` it hangs from. */
  const chainedFrom = new Map<string, string>();
  const chainRoot = (key: string, hops = 0): string => (chainedFrom.has(key) && hops < MAX_REEXPORT_DEPTH ? chainRoot(chainedFrom.get(key)!, hops + 1) : key);
  const routes: DetectedRoute[] = [];
  /** A mount child resolved to nothing a router could be (H2, M3). */
  let unresolvedMount = false;
  for (const f of facts) {
    for (const m of f.mounts) {
      const parent = global(f, m.parent);
      const child = resolveChild(f, m.child);
      if (parent && (!child || !bindings.has(child))) {
        // `app.use(requireAuth)`: a `use` argument that is not a router is middleware.
        addGuard(parent, { prefix: m.prefix, source: m.source });
        // A sub-app that cannot be resolved (`app.route('/', routes.todos)`): its routes are
        // unreadable (H1). Round 7, M3: a `use` child too — it may be a router whose routes
        // would otherwise vanish — unless it is a package's middleware or a function the
        // project exports.
        if (m.via === 'route' || m.member || !(m.middlewareOnly || importsFunction(f, m.child))) {
          routes.push(await opaqueRoute(f, m.call, `(routes from app.${m.via} …)`));
          unresolvedMount = true;
        }
        continue;
      }
      if (!parent || !child) continue;
      if (m.via === 'chain') chainedFrom.set(child, parent);
      children.set(parent, [...(children.get(parent) ?? []), { prefix: m.prefix, child, at: m.at === null ? null : [f.file.path, m.at] }]);
      mounted.add(child);
    }
    for (const g of f.guards) addGuard(global(f, g.key), g);
  }
  const roots = [...bindings.entries()].filter(([key, b]) => !mounted.has(key) && b.kind !== 'express-router' && b.kind !== 'express-route');
  const guardsUnder = guardsUnderOf(bindings, guards, children);

  // Which roots the server serves: `listen` / a host call, or the default export of a file
  // no other project file imports (a sub-app module exports itself the same way). H2: an
  // unknown import target or a mount that resolves to nothing may import ANY module, so
  // while the project has one, a default export is not taken for "served".
  const unresolved = unresolvedMount || facts.some((f) => f.unresolved);
  const imported = new Set(facts.flatMap((f) => [...[...f.imports.values()].map((i) => i.file), ...[...f.reexports.values()].map((r) => r.file), ...f.reexportAll]));
  const served = new Set(facts.flatMap((f) => [
    ...[...f.served].map((k) => global(f, k)),
    !unresolved && f.exportedDefault !== null && !imported.has(f.file.path) ? global(f, f.exportedDefault) : null,
  ].filter((k): k is string => k !== null).map((k) => chainRoot(k))));
  const servedRoots = roots.filter(([key]) => served.has(key));
  // H3: with none served, a project's ONLY root is trusted while nothing is unresolved —
  // several roots, or anything out of sight, and none is. Never "the first binding".
  const trusted = new Set((servedRoots.length > 0 ? servedRoots : roots.length === 1 && !unresolved ? roots : []).map(([key]) => key));
  /** What the panel names as the server (display only — trust is `trusted`). */
  const entryRoot = servedRoots[0] ?? roots[0] ?? null;

  const visit = async (key: string, prefix: string, ancestors: ReadonlySet<string>, guarded: readonly PlacedGuard[], order: RegistrationOrder, isTrusted: boolean): Promise<void> => {
    // A cycle guard on the PATH, not a global "seen": a router mounted at two prefixes is listed at both.
    if (ancestors.has(key)) return;
    const binding = bindings.get(key)!;
    const base = joinPath(prefix, binding.basePath);
    const here = [...guarded, ...guardsUnder(key, prefix, ancestors)];
    for (const { file: f, route: r } of registrations.get(key) ?? []) {
      const full = r.path === null ? '(dynamic)' : joinPath(base, r.path);
      const applied = here.filter((g) => guardApplies(full, g.path, g.exact)).map((g) => g.source);
      const all = [...(r.guards ? [r.guards] : []), ...applied];
      const closure = guardClosure(all, byFile);
      routes.push(await detected(f, binding.kind === 'hono' ? 'hono' : 'express', r, full, {
        middleware: r.middleware || applied.length > 0 || !isTrusted,
        guardText: closure.text,
        guardLabels: all.map((s) => s.label).filter((label) => label !== ''),
        order: [...order, [f.file.path, registrationAt(r.call)]],
        unreadableGuard: closure.opaque,
      }));
    }
    const next = new Set([...ancestors, key]);
    for (const { prefix: p, child, at } of children.get(key) ?? []) {
      await visit(child, joinPath(base, p), next, here, at ? [...order, at] : order, isTrusted);
    }
  };
  for (const [key] of roots) await visit(key, '', new Set(), [], [[key, 0]], trusted.has(key));

  // An app handed to a function that is not a host: its routes may be registered out of sight.
  for (const f of facts) {
    for (const p of f.passedOut) {
      const key = global(f, p.key);
      if (key && bindings.has(key)) routes.push(await opaqueRoute(f, p.call, p.label));
    }
  }
  const opaqueFile = facts.find((f) => f.opaque);
  if (!entryRoot && !opaqueFile) return null;
  if (roots.length === 0 && opaqueFile) routes.push(await opaqueRoute(opaqueFile, opaqueFile.opaque!, '(server)'));
  const framework: ServerFramework = !entryRoot ? 'opaque' : entryRoot[1].kind === 'hono' ? 'hono' : 'express';
  const entry = entryRoot?.[1].file.file.path ?? opaqueFile!.file.path;

  // Blockers only from the SERVER's files (those declaring a server, and what they
  // import): a React component's `setInterval` or `socket.io-client` runs in the
  // browser and is not something the hosted site fails to run.
  const serverFiles = new Set<string>();
  for (const f of facts) {
    if (f.bindings.size === 0 && f.routes.length === 0 && !f.opaque) continue;
    serverFiles.add(f.file.path);
    for (const i of f.imports.values()) serverFiles.add(i.file);
  }
  const blockers = facts.filter((f) => serverFiles.has(f.file.path)).flatMap((f) => f.blockers);
  return inventoryOf(entry, framework, routes, blockers);
}
