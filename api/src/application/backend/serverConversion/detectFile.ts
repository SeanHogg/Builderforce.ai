/**
 * One file's pass of the server detector (`detect.ts`): its bindings, routes, mounts,
 * guards, hand-offs, imports and exports, as `FileFacts`. Split out so the detector's
 * project-wide assembly stays one readable function.
 *
 * Exports are followed the way a module system does (round 6, H1): an ES re-export
 * (`export { default as todos } from './todos'`, `export * from`), a namespace import
 * (`import * as routes` → `routes.todos`), and CommonJS (`module.exports = { todos }`,
 * `exports.todos = todos`, `const routes = require('./routes')` → `routes.todos`;
 * `detectExports.ts`).
 *
 * Imports resolve through the project's tsconfig/jsconfig `paths` aliases (round 7, H2).
 * A specifier whose target stays unknown — an alias that resolves to nothing, a `#`
 * import, a template or computed `import()` / `require()` — marks the file `unresolved`,
 * as does a mount child that resolves to nothing (M3): something out of sight may import
 * or mount a module, so no `export default` is trusted as a served root beside it.
 *
 * A guard imported from a workspace file detection did not read (outside the candidate
 * set) cannot be hashed: its `GuardSource` is `opaque`, and the routes behind it are
 * opaque-entry (round 6, L3).
 */

import { argsOf, calleeOf, identifierName, isNode, lineOf, memberPath, memberProperty, stringValue, unwrap, walk, type AstNode } from './ast';
import {
  blockerFor, fetchTarget, hasFetch, HOSTING_CALLS, isFunctionNode, isHarmlessMiddleware, isRequireOf, isVerb, OPAQUE_REGISTRATIONS,
  registrationPaths, resolveModule, rootIdentifier, takesNext, usePrefix, verbMethod,
  type ModuleScope, type PackageImport, type SourceFile,
} from './detectHelpers';
import { noteExport } from './detectExports';
import { recordTerminalOn, type Binding, type FileFacts } from './detectFacts';
import { guardSourceOf, type GuardSource } from './detectGuards';

/**
 * `scope.known`: the files detection parsed. `scope.listed`: every other workspace path —
 * an import that resolves only there is a file detection did not read. `scope.aliases`:
 * the project's path aliases.
 */
export function analyzeFile(file: SourceFile, program: AstNode, scope: ModuleScope, importedKind: (key: string) => Binding['kind'] | undefined): FileFacts {
  const facts: FileFacts = {
    file, bindings: new Map(), aliases: new Map(), routes: [], mounts: [], guards: [], passedOut: [], served: new Set(),
    exportedDefault: null, exports: new Map(), functionExports: new Set(), reexports: new Map(), reexportAll: [], imports: new Map(),
    outside: new Set(), unresolved: false, stores: new Set(), blockedNames: new Map(), blockers: [], opaque: null,
  };
  const expressNames = new Set<string>();
  const routerNames = new Set<string>();
  const honoNames = new Set<string>();
  const httpNames = new Set<string>();
  /** Locals naming a whole project module (`import * as routes`, `const routes = require('./routes')`). */
  const namespaces = new Set<string>();
  const functions = new Map<string, AstNode>();
  /** `const requireAuth = (req, res, next) => …`: read only to ask whether it takes `next`. */
  const constFunctions = new Map<string, AstNode>();
  /** Every module-level `const x = <init>`: `const corsMw = cors()` is judged by its initializer. */
  const constInits = new Map<string, AstNode>();
  /** Local name → the package it was imported from: what makes `cors()` the real `cors`. */
  const packages = new Map<string, PackageImport>();
  let defaultExport: AstNode | null = null;
  /** `export default { fetch: app.fetch }`: the app it serves, resolved once bindings are known (H3). */
  let defaultFetch: { target: AstNode | null; stmt: AstNode } | null = null;
  const at = (node: AstNode) => lineOf(file.source, node.start);

  /** Where `specifier` leads from this file; a target no one can know marks the file `unresolved` (H2). */
  const resolve = (specifier: string | null) => {
    const target = resolveModule(file.path, specifier, scope);
    if (target.kind === 'unresolved') facts.unresolved = true;
    if (target.kind === 'unread') facts.outside.add('@unread:' + target.path);
    if (target.kind === 'file') facts.imports.set('@file:' + target.path, { file: target.path, name: '*' });
    return target;
  };
  const resolvedFile = (specifier: string | null): string | null => {
    const target = resolve(specifier);
    return target.kind === 'file' ? target.path : null;
  };

  const noteModule = (specifier: string, locals: Array<{ local: string; imported: string }>, node: AstNode, whole = false) => {
    const blocked = blockerFor(specifier);
    if (blocked) {
      facts.blockers.push({ kind: blocked, file: file.path, line: at(node), detail: specifier });
      for (const { local } of locals) facts.blockedNames.set(local, blocked);
    }
    const target = resolve(specifier);
    for (const { local, imported } of locals) {
      if (specifier === 'express') (imported === 'Router' ? routerNames : expressNames).add(local);
      if (specifier === 'hono' && imported === 'Hono') honoNames.add(local);
      if (/^(node:)?https?$/.test(specifier)) httpNames.add(local);
      if (target.kind === 'package') packages.set(local, { specifier, imported });
      if (target.kind === 'file') {
        facts.imports.set(local, { file: target.path, name: imported });
        if (whole || imported === '*') namespaces.add(local);
      } else if (target.kind === 'unread') facts.outside.add(local);
    }
  };

  // Pass 1: module-level declarations, imports and exports.
  for (const raw of (program.body as unknown[]) ?? []) {
    const stmt = unwrap(raw);
    if (!stmt) continue;
    if (stmt.type === 'ImportDeclaration') {
      const specifier = stringValue(stmt.source) ?? '';
      const locals = ((stmt.specifiers as AstNode[]) ?? []).map((s) => ({
        local: identifierName(s.local) ?? '',
        imported: s.type === 'ImportSpecifier' ? (identifierName(s.imported) ?? stringValue(s.imported) ?? '')
          : s.type === 'ImportNamespaceSpecifier' ? '*' : 'default',
      }));
      noteModule(specifier, locals, stmt);
    }
    // `export { default as todos } from './todos'`, `export * from './routes'`: followed, not read here.
    const from = (stmt.type === 'ExportNamedDeclaration' || stmt.type === 'ExportAllDeclaration') && isNode(stmt.source)
      ? resolvedFile(stringValue(stmt.source)) : null;
    if (from && stmt.type === 'ExportAllDeclaration' && !stmt.exported) facts.reexportAll.push(from);
    if (from && stmt.type === 'ExportNamedDeclaration') {
      for (const s of (stmt.specifiers as AstNode[]) ?? []) {
        const name = identifierName(s.local) ?? stringValue(s.local);
        const exported = identifierName(s.exported) ?? stringValue(s.exported);
        if (name && exported) facts.reexports.set(exported, { file: from, name });
      }
    }
    const decl = stmt.type === 'ExportNamedDeclaration' && isNode(stmt.declaration) ? stmt.declaration : stmt;
    const fnName = decl.type === 'FunctionDeclaration' ? identifierName(decl.id) : null;
    if (fnName) {
      functions.set(fnName, decl);
      if (stmt !== decl) facts.exports.set(fnName, fnName); // `export function requireAuth` (M3)
    }
    if (decl.type === 'VariableDeclaration') {
      for (const d of (decl.declarations as AstNode[]) ?? []) {
        const name = identifierName(d.id);
        if (name && unwrap(d.init)?.type === 'ArrayExpression') facts.stores.add(name);
        if (name && isFunctionNode(unwrap(d.init))) constFunctions.set(name, unwrap(d.init)!);
        if (name && unwrap(d.init)) constInits.set(name, unwrap(d.init)!);
        if (name && stmt !== decl) facts.exports.set(name, name);
      }
    }
    if (stmt.type === 'ExportDefaultDeclaration') {
      const target = unwrap(stmt.declaration);
      // `export default { fetch: app.fetch }` serves `app` (H3); a `fetch` of its own is an opaque server.
      if (hasFetch(target)) defaultFetch = { target: fetchTarget(target), stmt };
      else if (target) defaultExport = target;
      if (isFunctionNode(target) || target?.type === 'FunctionDeclaration') facts.functionExports.add('default');
    }
  }

  const bindingOf = (expr: unknown): string | null => {
    const node = unwrap(expr);
    if (!node) return null;
    if (node.type === 'Identifier') return facts.aliases.get(node.name as string) ?? (facts.imports.has(node.name as string) ? `import:${node.name}` : null);
    // `routes.todos` on a whole imported module: the module's `todos` export.
    if (node.type === 'MemberExpression') {
      const ns = identifierName(node.object);
      const member = memberProperty(node);
      const whole = ns && namespaces.has(ns) ? facts.imports.get(ns) : undefined;
      if (!whole || !member) return null;
      facts.imports.set(`${ns}.${member}`, { file: whole.file, name: member });
      return `import:${ns}.${member}`;
    }
    // Keys are offset-based and kind-tagged: `new Hono().basePath('/api')` starts at
    // the same offset as its `new Hono()`, and the two are different bindings.
    if (node.type === 'NewExpression' && honoNames.has(identifierName(calleeOf(node)) ?? '')) {
      const key = `@new:${node.start}`;
      if (!facts.bindings.has(key)) facts.bindings.set(key, { kind: 'hono', basePath: '' });
      return key;
    }
    if (node.type !== 'CallExpression') return null;
    const callee = calleeOf(node);
    const calleeName = identifierName(callee);
    // `app.use('/api', require('./routes/todos'))`: that module's export.
    if (calleeName === 'require') {
      const required = resolvedFile(stringValue(argsOf(node)[0]));
      if (!required) return null;
      facts.imports.set(`@require:${node.start}`, { file: required, name: 'default' });
      return `import:@require:${node.start}`;
    }
    const path = memberPath(callee);
    // `require('express')()` is an app and `require('express').Router()` a router (round 7, M3).
    const isRouter = (calleeName && routerNames.has(calleeName)) || (path?.length === 2 && expressNames.has(path[0]!) && path[1] === 'Router') ||
      (callee?.type === 'MemberExpression' && memberProperty(callee) === 'Router' && isRequireOf(callee.object, 'express'));
    if ((calleeName && expressNames.has(calleeName)) || isRequireOf(callee, 'express') || isRouter) {
      const key = `@call:${node.start}`;
      if (!facts.bindings.has(key)) facts.bindings.set(key, { kind: isRouter ? 'express-router' : 'express-app', basePath: '' });
      return key;
    }
    if (callee?.type !== 'MemberExpression') return null;
    const prop = memberProperty(callee);
    const parent = bindingOf(callee.object);
    if (!parent || !prop) return null;
    const args = argsOf(node);
    // `new Hono().basePath('/api')` and Express's `app.route('/todos')` (one argument):
    // a child binding whose routes all sit under that path.
    const isRoutePath = prop === 'route' && args.length === 1 && stringValue(args[0]) !== null;
    if (prop === 'basePath' || isRoutePath) {
      const key = prop === 'basePath' ? `@base:${node.end}` : `@route:${node.end}`;
      if (!facts.bindings.has(key)) {
        facts.bindings.set(key, { kind: prop === 'basePath' ? 'hono' : 'express-route', basePath: stringValue(args[0]) ?? '' });
        // Always a binding, never a guard; its routes keep their own registration order (`at: null`).
        facts.mounts.push({ parent, prefix: '', child: { key }, source: { text: '', files: [], label: '' }, at: null, via: 'chain', call: node });
      }
      return key;
    }
    // Express and Hono verbs return the app, so a chain stays on its binding.
    return isVerb(prop) || OPAQUE_REGISTRATIONS.has(prop) || prop === 'use' || prop === 'route' ? parent : null;
  };

  /** An identifier argument stands for its `const` initializer, when the file has one. */
  const resolved = (arg: unknown): AstNode | null => constInits.get(identifierName(unwrap(arg)) ?? '') ?? unwrap(arg);
  /** An argument before the handler, or a `use()` argument that is not a router: middleware, unless harmless. */
  const isGuard = (arg: unknown): boolean => !isHarmlessMiddleware(resolved(arg), packages);
  /** A route argument this file defines: an inline function, a function declaration or a const arrow. */
  const localFunction = (arg: unknown): AstNode | null => {
    const node = unwrap(arg);
    const name = identifierName(node) ?? '';
    return isFunctionNode(node) ? node : functions.get(name) ?? constFunctions.get(name) ?? null;
  };
  /** What guard arguments of `call` run: local definitions by text, imported ones by file (L7), unread ones opaque (L3). */
  const guardSource = (call: AstNode, args: readonly unknown[], labelArgs: readonly unknown[] = args): GuardSource => guardSourceOf(file.source, call, args,
    (a) => localFunction(a) ?? constInits.get(identifierName(a) ?? '') ?? null,
    (a) => facts.imports.get(rootIdentifier(a) ?? '')?.file ??
      (isNode(a) && a.type === 'CallExpression' && identifierName(calleeOf(a)) === 'require' ? resolvedFile(stringValue(argsOf(a)[0])) : null),
    (a) => facts.outside.has(rootIdentifier(a) ?? ''),
    labelArgs);
  /** A route argument that can hand the request on: a local function taking `next`. */
  const passesOn = (arg: unknown, hono: boolean): boolean => takesNext(localFunction(arg), hono);
  /** A route argument this file cannot read (imported, or built by a call) that is not harmless: it may call `next`. */
  const unreadable = (arg: unknown): boolean => localFunction(arg) === null && isGuard(unwrap(arg)!);
  /** The arguments of a registration that may hand the request on — what its guard label names. */
  const handingOn = (args: readonly unknown[], hono: boolean): unknown[] => args.filter((a) => passesOn(a, hono) || unreadable(a));

  // Pass 2: bindings by name, then every route, mount and hand-off in the file.
  walk(program, (node) => {
    if (node.type === 'VariableDeclarator') {
      const name = identifierName(node.id);
      const key = name ? bindingOf(node.init) : null;
      if (name && key) facts.aliases.set(name, key);
      // `const ws = require('ws')`, `const { exec } = require('child_process')`.
      const init = unwrap(node.init);
      if (init?.type === 'CallExpression' && identifierName(calleeOf(init)) === 'require') {
        const specifier = stringValue(argsOf(init)[0]) ?? '';
        const id = unwrap(node.id);
        const locals = id?.type === 'ObjectPattern'
          ? ((id.properties as AstNode[]) ?? []).map((p) => ({ local: identifierName(p.value) ?? '', imported: identifierName(p.key) ?? '' }))
          : [{ local: name ?? '', imported: 'default' }];
        noteModule(specifier, locals.filter((l) => l.local), init, id?.type !== 'ObjectPattern');
      }
    }
    noteExport(node, facts);
    // `await import('./routes/todos')`: that file is imported, so its `export default` is not a server of its own.
    const dynamic = node.type === 'ImportExpression' ? resolvedFile(stringValue(node.source)) : null;
    if (dynamic) facts.imports.set(`@dynamic:${node.start}`, { file: dynamic, name: '*' });
    if (node.type !== 'CallExpression') return;
    const callee = calleeOf(node);
    const calleeName = identifierName(callee);
    // `require(name)`, `require(`./${x}`)`: a module no one can name (H2).
    if (calleeName === 'require') resolve(stringValue(argsOf(node)[0]));
    if (calleeName === 'setInterval') facts.blockers.push({ kind: 'background-timer', file: file.path, line: at(node), detail: 'setInterval' });
    if (calleeName === 'upgradeWebSocket') facts.blockers.push({ kind: 'websocket', file: file.path, line: at(node), detail: 'upgradeWebSocket' });
    const path = memberPath(callee);
    // Only node's own `createServer` — Vite and friends export one too, and a dev script is not a server.
    if ((calleeName === 'createServer' && httpNames.has(calleeName)) ||
      (path?.length === 2 && httpNames.has(path[0]!) && path[1] === 'createServer')) facts.opaque = facts.opaque ?? node;
    const args = argsOf(node);
    const hostName = calleeName ?? (callee?.type === 'MemberExpression' ? memberProperty(callee) : null);
    const hosting = hostName !== null && HOSTING_CALLS.has(hostName);
    // An app handed to anything else (`registerRoutes(app)`) may gain routes we cannot see.
    for (const arg of args) {
      // `serve({ fetch: app.fetch })`, `Bun.serve({ fetch: app.fetch })` serve `app` too (H3).
      const fetched = hosting ? fetchTarget(arg) : null;
      const passed = unwrap(arg)?.type === 'Identifier' ? bindingOf(arg) : fetched ? bindingOf(fetched) : null;
      if (!passed) continue;
      if (hosting) facts.served.add(passed);
      else if (callee?.type !== 'MemberExpression' || !bindingOf(callee.object)) {
        facts.passedOut.push({ key: passed, call: node, label: `(routes added by ${hostName ?? 'a function'})` });
        // `setupAuth(app)` may add `app.use(requireAuth)` out of sight: every route may be guarded.
        facts.guards.push({ key: passed, prefix: '', source: guardSource(node, [callee]) });
      }
    }
    if (callee?.type !== 'MemberExpression') return;
    const prop = memberProperty(callee);
    const key = bindingOf(callee.object);
    if (!key || !prop) return;
    const kind = facts.bindings.get(key)?.kind ?? importedKind(key);
    const hono = kind === 'hono';
    if (prop === 'listen') facts.served.add(key);
    if (isVerb(prop)) {
      const first = stringValue(args[0]);
      const onRoute = kind === 'express-route';
      if (args.length < 1 || (first !== null && args.length < 2)) return; // `app.get('env')` reads a setting
      if (first === null && !onRoute && args.length < 2) return;
      const handlerArgs = first !== null ? args.slice(1) : onRoute ? args : args.slice(1);
      const last = unwrap(handlerArgs[handlerArgs.length - 1]);
      const handler = localFunction(last);
      const middleware = handlerArgs.slice(0, -1).some((a) => isGuard(a));
      const paths = onRoute && first === null ? [''] : registrationPaths(args[0]);
      const guards = middleware ? guardSource(node, handlerArgs.slice(0, -1)) : null;
      // A verb call is middleware — whatever the method of the route behind it — when one
      // of its functions takes `next` (`app.get('/x', (req, res, next) => …)`), or when one
      // is a function this file cannot read (`app.all('/api/me', requireAuth)`, imported or
      // built by a call: Express runs it in order, and it may call `next`). It guards only
      // the routes its OWN path pattern matches (round 6, L2: `app.get('/', home)` guards
      // `/`, not every route; `/todos/:id` guards `/todos/import`); a wildcard path keeps
      // its literal prefix, and a dynamic path guards the whole binding. Only `use` guards
      // a prefix subtree. A route whose final function is this file's own and none of whose
      // functions hands the request on (`app.get('*', (req, res) => res.sendFile(index))`)
      // guards nothing and is TERMINAL: it answers every request it matches (round 7, M1).
      const passing = handingOn(handlerArgs, hono);
      const terminal = passing.length === 0 && handler !== null;
      const source = passing.length ? guardSource(node, handlerArgs, passing) : null;
      for (const path of new Set(paths)) {
        facts.routes.push({ key, method: verbMethod(prop), call: node, path, handler, middleware, guards, terminal });
        if (source) facts.guards.push({ key, prefix: path ?? '', source, ...(path !== null ? { exact: true } : {}) });
      }
      return;
    }
    // Registrations conversion does not model: listed as opaque, never dropped.
    if (OPAQUE_REGISTRATIONS.has(prop) && args.length >= 2 && (prop !== 'on' || hono)) {
      const fns = args.slice(prop === 'on' ? 2 : 1);
      // L4: only harmless middleware (`app.options('*', cors())`) changes nothing a handler answers.
      if (prop !== 'param' && fns.every((a) => !isGuard(a))) return;
      const passing = handingOn(fns, hono);
      if (prop === 'on' && !passing.length && localFunction(fns.at(-1)) && recordTerminalOn(facts, key, node)) return;
      facts.passedOut.push({ key, call: node, label: `(app.${prop} …)` });
      // `app.param('id', fn)` runs before every route with that parameter.
      if (prop === 'param') facts.guards.push({ key, prefix: '', source: guardSource(node, fns) });
      // H1: like a verb, a function here that may hand the request on guards what its own
      // pattern matches — each path of Hono's `on(methods, path | paths, …)`, whatever the methods.
      else if (passing.length > 0) {
        const source = guardSource(node, fns, passing);
        for (const p of registrationPaths(prop === 'on' ? args[1] : args[0])) {
          facts.guards.push({ key, prefix: p ?? '', source, ...(p !== null ? { exact: true } : {}) });
        }
      }
      return;
    }
    if (prop === 'use' || (prop === 'route' && args.length > 1)) {
      const prefix = stringValue(args[0]);
      for (const arg of args.slice(prefix === null ? 0 : 1)) {
        // A function this file defines: middleware when it can call `next`; otherwise it
        // answers every request that reaches it — a terminal fallback
        // (`app.use((req, res) => res.sendFile(index))`), listed as its own route, like
        // `app.get('*', …)`, and guarding nothing.
        const fn = localFunction(arg);
        const source = guardSource(node, [arg]);
        if (fn) {
          if (prop !== 'use') continue;
          if (passesOn(arg, hono)) facts.guards.push({ key, prefix: usePrefix(prefix), source });
          else facts.routes.push({ key, method: 'ANY', call: node, path: `${usePrefix(prefix)}/*`, handler: fn, middleware: false, guards: null, terminal: true });
          continue;
        }
        if (!isGuard(arg)) continue; // harmless: `express.json()`, `const corsMw = cors(); app.use(corsMw)`
        const name = identifierName(arg);
        const childKey = name ? null : bindingOf(arg);
        const member = unwrap(arg)?.type === 'MemberExpression';
        // A package's middleware (`session`, `rateLimit(…)`, `passport.initialize()`) is never a router (M3).
        const fromPackage = packages.has(rootIdentifier(resolved(arg)) ?? '');
        const mount = {
          parent: key, prefix: usePrefix(prefix), source, at: unwrap(arg)!.start, via: prop as 'use' | 'route', call: node,
          ...(member ? { member } : {}), ...(fromPackage ? { middlewareOnly: true as const } : {}),
        };
        if (name) facts.mounts.push({ ...mount, child: { local: name } });
        else if (childKey && childKey !== key) facts.mounts.push({ ...mount, child: { key: childKey } });
        else {
          // A child this file cannot name (`app.route('/', routes.todos)` on a local object,
          // `app.use('/api', makeRouter())`): it may be a router, so its routes are listed as
          // unreadable (H1, M3) — and, mounted out of sight, it may be a module that exports
          // itself, so no `export default` is trusted as served beside it (H2).
          if (prop === 'route' || member || !fromPackage) {
            facts.passedOut.push({ key, call: node, label: `(routes from app.${prop} …)` });
            facts.unresolved = true;
          }
          if (prop === 'use') facts.guards.push({ key, prefix: usePrefix(prefix), source });
        }
      }
    }
  });

  // Exports name binding KEYS from here on. An export of an import is followed as a
  // re-export (`import { todos } from './todos'; export { todos }`); a function is recorded
  // as one (M3); any other is dropped.
  for (const [exported, local] of facts.exports) {
    const key = facts.aliases.get(local);
    if (key) { facts.exports.set(exported, key); continue; }
    facts.exports.delete(exported);
    if (functions.has(local) || constFunctions.has(local)) facts.functionExports.add(exported);
    const imported = facts.imports.get(local);
    if (imported) facts.reexports.set(exported, imported);
  }
  const defaultKey = defaultExport ? bindingOf(defaultExport) : null;
  if (defaultKey) facts.exports.set('default', defaultKey);
  else if (functions.has(identifierName(defaultExport) ?? '') || constFunctions.has(identifierName(defaultExport) ?? '')) facts.functionExports.add('default');
  // `export default app`, `export { app as default }` and `module.exports = app` (H3) are how
  // Hono / Workers / Bun serve — unless another file imports this one (H1) or something in
  // the project cannot be resolved (H2): `detect.ts` decides.
  facts.exportedDefault = facts.exports.get('default') ?? null;
  if (defaultFetch) {
    const served = defaultFetch.target ? bindingOf(defaultFetch.target) : null;
    if (served) facts.served.add(served);
    else facts.opaque = facts.opaque ?? defaultFetch.stmt;
  }
  return facts;
}
