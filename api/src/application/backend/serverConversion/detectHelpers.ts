/**
 * The vocabulary `detect.ts` reads a server with: which calls are route verbs, which
 * modules can never run on a hosted site, which middleware is harmless, and how a
 * relative import resolves against the project's files. Pure data and pure functions,
 * split out so the detector itself stays one readable pass.
 */

import type { HandlerMethod } from '../handlerSpec';
import { matchRoute } from '../routeMatch';
import { argsOf, calleeOf, identifierName, memberProperty, stringValue, unwrap, type AstNode } from './ast';
import type { BlockerKind } from './types';

/** One source file of the project. */
export interface SourceFile {
  path: string;
  source: string;
}

const VERBS: Record<string, HandlerMethod> = {
  get: 'GET', post: 'POST', put: 'PUT', patch: 'PATCH', delete: 'DELETE', all: 'ANY',
};

/** Own keys only: `'constructor' in VERBS` is true. */
export const isVerb = (prop: string): boolean => Object.prototype.hasOwnProperty.call(VERBS, prop);
export const verbMethod = (prop: string): HandlerMethod => VERBS[prop]!;

const BLOCKED_MODULES: Array<[RegExp, BlockerKind]> = [
  [/^(ws|socket\.io|socket\.io-client)$/, 'websocket'],
  [/^(node:)?child_process$/, 'child-process'],
  [/\.node$/, 'native-module'],
  [/^(pg|pg-promise|postgres|mysql|mysql2(\/promise)?|mongoose|mongodb|prisma|@prisma\/client|sqlite3|better-sqlite3)$/, 'database-driver'],
];

export const blockerFor = (specifier: string): BlockerKind | null =>
  BLOCKED_MODULES.find(([re]) => re.test(specifier))?.[1] ?? null;

/** Global calls that can never run on a hosted site wherever they appear in a handler. */
export const BLOCKED_GLOBALS: ReadonlyMap<string, BlockerKind> = new Map([
  ['setInterval', 'background-timer'],
  ['upgradeWebSocket', 'websocket'],
]);

/**
 * Middleware that changes nothing a converted handler would answer differently: body
 * parsing (a handler reads the parsed body already), logging, static files, security
 * headers, CORS (a handler without a `cors` list is STRICTER, never looser). Anything
 * else — `requireAuth`, a validator, an inline `(req, res, next) => …` — may refuse a
 * request the final function never sees, so a route behind it needs the agent.
 *
 * A NAME is not enough: a local `function cors() { … }` may check anything. The callee
 * must resolve to an import from one of these packages (or any `hono/…` subpath).
 */
const HARMLESS_MIDDLEWARE = new Set([
  'json', 'urlencoded', 'text', 'raw', 'static', 'cors', 'morgan', 'helmet', 'compression',
  'logger', 'prettyJSON', 'secureHeaders', 'timing', 'requestId', 'cookieParser',
]);
const HARMLESS_PACKAGES = new Set(['express', 'cors', 'morgan', 'helmet', 'compression', 'cookie-parser', 'body-parser']);
/** Packages whose DEFAULT export is itself the middleware factory (`cors()`, `morgan('dev')`). */
const HARMLESS_DEFAULT_EXPORTS = new Set(['cors', 'morgan', 'helmet', 'compression', 'cookie-parser', 'body-parser']);
const isHarmlessPackage = (specifier: string): boolean => HARMLESS_PACKAGES.has(specifier) || specifier.startsWith('hono/');

/** A local name bound to a PACKAGE import: `import cors from 'cors'` → `{ specifier: 'cors', imported: 'default' }`. */
export interface PackageImport {
  specifier: string;
  imported: string;
}

/**
 * `express.json()`, `cors()`, `logger()` — a call to a known-harmless middleware
 * factory that resolves, through `packages` (the file's own imports), to a known package.
 */
export function isHarmlessMiddleware(raw: unknown, packages: ReadonlyMap<string, PackageImport>): boolean {
  const node = unwrap(raw);
  if (node?.type !== 'CallExpression') return false;
  const callee = unwrap(calleeOf(node));
  if (callee?.type === 'MemberExpression') {
    // `express.json()`, `bodyParser.urlencoded()`: the object is the package itself.
    const from = packages.get(identifierName(callee.object) ?? '');
    const name = memberProperty(callee);
    return !!from && from.imported === 'default' && isHarmlessPackage(from.specifier) && name !== null && HARMLESS_MIDDLEWARE.has(name);
  }
  const from = packages.get(identifierName(callee) ?? '');
  if (!from || !isHarmlessPackage(from.specifier)) return false;
  return from.imported === 'default' ? HARMLESS_DEFAULT_EXPORTS.has(from.specifier) : HARMLESS_MIDDLEWARE.has(from.imported);
}

/** A route path with a wildcard or pattern in it (`*`, `/api/*`, `/:id?`, `(\\d+)`). */
export const isPathPattern = (path: string): boolean => /[*?()[\]{}+]/.test(path);

/**
 * The literal part of a path before its first pattern segment — a wildcard or a
 * `:param`, which matches ANY value there (`:id` matches `import`):
 * `/api/*` → `/api`, `/todos/:id` → `/todos`, `*` → ``.
 */
function literalPrefix(path: string): string {
  const kept: string[] = [];
  for (const segment of path.split('/')) {
    if (isPathPattern(segment) || segment.startsWith(':')) break;
    kept.push(segment);
  }
  return kept.join('/');
}

/**
 * True when a route function can hand the request on (`next`): Express's third
 * parameter, Hono's second, any parameter named `next`, or a rest parameter
 * (`(...args) => …` receives `next` too). Such a function is middleware for whatever
 * is registered beside it, not a final handler.
 */
export function takesNext(fn: AstNode | null, hono: boolean): boolean {
  if (!fn || !isFunctionNode(fn) && fn.type !== 'FunctionDeclaration') return false;
  const params = (fn.params as unknown[]) ?? [];
  return params.length > (hono ? 1 : 2) ||
    params.some((p) => identifierName(p) === 'next' || unwrap(p)?.type === 'RestElement');
}

/**
 * Calls on an app or router that register request handling conversion cannot read:
 * Hono's `on(methods, path, …)`, `options`/`head` routes, and Express's `param(name, fn)`
 * (which runs before every route with that `:param`). Each is listed as an opaque route,
 * never silently dropped — and, like a verb, one whose function can hand the request on
 * guards the paths its own pattern matches (round 7, H1). One that runs only harmless
 * middleware (`app.options('*', cors())`) is neither (L4).
 */
export const OPAQUE_REGISTRATIONS = new Set(['on', 'options', 'head', 'param']);

/** Calls that HOST an app rather than add routes to it — passing the app to one is not opaque. */
export const HOSTING_CALLS = new Set(['serve', 'handle', 'createServer', 'createAdaptorServer', 'listen']);

const SOURCE_EXT = ['.ts', '.mts', '.cts', '.js', '.mjs', '.cjs', '.tsx', '.jsx'];

/** Resolve `./routes/todos` from `src/server.ts` against the project's files. */
export function resolveImport(from: string, specifier: string, known: ReadonlySet<string>): string | null {
  if (!specifier.startsWith('.')) return null;
  const parts = from.split('/').slice(0, -1);
  for (const seg of specifier.split('/')) {
    if (seg === '..') parts.pop();
    else if (seg !== '.' && seg !== '') parts.push(seg);
  }
  const base = parts.join('/');
  const stem = base.replace(/\.(js|mjs|cjs)$/, '');
  const candidates = [base, ...SOURCE_EXT.map((e) => `${stem}${e}`), ...SOURCE_EXT.map((e) => `${base}/index${e}`)];
  return candidates.find((c) => known.has(c)) ?? null;
}

/**
 * A tsconfig/jsconfig `paths` alias (round 7, H2): `"@/*": ["src/*"]` is prefix `@/`,
 * targets `src/`; a key without `*` matches only itself (`exact`).
 */
export interface PathAlias {
  prefix: string;
  targets: string[];
  exact: boolean;
}

/** Resolve a relative specifier, or one a path alias rewrites, against the project's files. */
export function resolveSpecifier(from: string, specifier: string, known: ReadonlySet<string>, aliases: readonly PathAlias[] = []): string | null {
  if (specifier.startsWith('.')) return resolveImport(from, specifier, known);
  for (const a of aliases) {
    if (a.exact ? specifier !== a.prefix : !specifier.startsWith(a.prefix)) continue;
    for (const target of a.targets) {
      const hit = resolveImport('', `./${target}${a.exact ? '' : specifier.slice(a.prefix.length)}`, known);
      if (hit) return hit;
    }
  }
  return null;
}

/** An npm package name (`hono`, `@hono/node-server`, `node:http`, `express/lib/x`) — never `@/x`, `~/x` or `#x`. */
export const isBarePackage = (specifier: string): boolean =>
  /^(node:)?(@[a-z0-9][\w.-]*\/)?[a-z0-9][\w.-]*(\/\S*)?$/i.test(specifier);

/** Where an import specifier leads (round 7, H2). */
export type ModuleTarget =
  /** A file detection read. */
  | { kind: 'file'; path: string }
  /** A workspace file detection did not read: what it runs cannot be hashed (L3). */
  | { kind: 'unread'; path: string }
  | { kind: 'package' }
  /**
   * A relative path naming no workspace file. It names its target exactly, so it can never
   * be a file detection read — it cannot hide who imports a served root.
   */
  | { kind: 'missing' }
  /** An alias, `#` import or absolute path whose target is not known: it may be ANY file (H2). */
  | { kind: 'unresolved' };

/** What `resolveModule` resolves against: the files read, the workspace's other files, the path aliases. */
export interface ModuleScope {
  known: ReadonlySet<string>;
  listed: ReadonlySet<string>;
  aliases: readonly PathAlias[];
}

/** Resolve a specifier written in `from`; null `specifier` (a template or computed path) is unresolved. */
export function resolveModule(from: string, specifier: string | null, scope: ModuleScope): ModuleTarget {
  if (specifier === null) return { kind: 'unresolved' };
  const read = resolveSpecifier(from, specifier, scope.known, scope.aliases);
  if (read) return { kind: 'file', path: read };
  const unread = resolveSpecifier(from, specifier, scope.listed, scope.aliases);
  if (unread) return { kind: 'unread', path: unread };
  if (specifier.startsWith('.')) return { kind: 'missing' };
  // A catch-all `"*"` alias does not make every package name an alias.
  const aliased = scope.aliases.some((a) => a.prefix !== '' && (a.exact ? specifier === a.prefix : specifier.startsWith(a.prefix)));
  return !aliased && isBarePackage(specifier) ? { kind: 'package' } : { kind: 'unresolved' };
}

/**
 * Where a registration call sits in its file's registration order (round 7, L1): the
 * method NAME's offset (`.get` in `app.get(…)`), so each call of a chain
 * (`app.get('/a', h).get('/b', h)`, `route('/p').get(h).post(h)`) gets its own step —
 * every call of a chain starts at the same offset, its names do not.
 */
export function registrationAt(call: AstNode): number {
  const callee = calleeOf(call);
  const property = callee?.type === 'MemberExpression' ? unwrap(callee.property) : null;
  return property?.start ?? call.start;
}

/**
 * The app a host is handed as its `fetch` (round 7, H3): `{ fetch: app.fetch }`,
 * `{ fetch: app.fetch.bind(app) }` or `{ fetch: app }` → the `app` node. Null when the
 * object has no `fetch`, or its `fetch` is a function of its own (an opaque server).
 */
export function fetchTarget(raw: unknown): AstNode | null {
  const object = unwrap(raw);
  if (object?.type !== 'ObjectExpression') return null;
  const prop = ((object.properties as AstNode[]) ?? []).find((p) => p.type === 'Property' && p.method !== true &&
    (identifierName(p.key) === 'fetch' || stringValue(p.key) === 'fetch'));
  let value = unwrap(prop?.value);
  if (value?.type === 'CallExpression' && memberProperty(calleeOf(value) ?? value) === 'bind') value = unwrap(calleeOf(value)!.object);
  if (value?.type === 'MemberExpression' && memberProperty(value) === 'fetch') return unwrap(value.object);
  return value?.type === 'Identifier' ? value : null;
}

/** True when `raw` has a `fetch` property at all — a Workers / Bun module object. */
export const hasFetch = (raw: unknown): boolean => {
  const object = unwrap(raw);
  return object?.type === 'ObjectExpression' &&
    ((object.properties as AstNode[]) ?? []).some((p) => identifierName(p.key) === 'fetch' || stringValue(p.key) === 'fetch');
};

/** The identifier an expression is built from: `a` in `a`, `a.b.c`, `a()`, `a.b()`. */
export function rootIdentifier(raw: unknown): string | null {
  const node = unwrap(raw);
  if (!node) return null;
  if (node.type === 'Identifier') return node.name as string;
  if (node.type === 'MemberExpression') return rootIdentifier(node.object);
  if (node.type === 'CallExpression' || node.type === 'NewExpression') return rootIdentifier(node.callee);
  return null;
}

/** The literal paths a registration names (Hono's `on` takes an array): `[null]` when any is computed. */
export function registrationPaths(raw: unknown): Array<string | null> {
  const node = unwrap(raw);
  if (node?.type === 'ArrayExpression') {
    const paths = ((node.elements as unknown[]) ?? []).map((e) => stringValue(e));
    return paths.length > 0 && paths.every((p) => p !== null) ? paths : [null];
  }
  return [stringValue(node)];
}

/** `require('<specifier>')`, unwrapped. */
export const isRequireOf = (raw: unknown, specifier: string): boolean => {
  const node = unwrap(raw);
  return node?.type === 'CallExpression' && identifierName(calleeOf(node)) === 'require' && stringValue(argsOf(node)[0]) === specifier;
};

/** Module specifiers a file imports, re-exports or requires — read from text, for pre-filtering. */
export function importSpecifiers(source: string): string[] {
  const out: string[] = [];
  for (const m of source.matchAll(/(?:from\s*|require\s*\(\s*|import\s*\(\s*|^\s*import\s+)['"]([^'"]+)['"]/gm)) out.push(m[1]!);
  return out;
}

export const joinPath = (...parts: string[]): string => {
  const joined = parts.map((p) => p.replace(/^\/+|\/+$/g, '')).filter(Boolean).join('/');
  return `/${joined}`;
};

/** A `use` prefix as a path: Hono's `'*'` / `'/admin/*'` cover a subtree, like Express's `'/admin'`. */
export const usePrefix = (raw: string | null): string => (raw ?? '').replace(/\/?\*$/, '');

/** True when `path` is `prefix` or below it. */
const underPrefix = (path: string, prefix: string): boolean =>
  prefix === '/' || path === prefix || path.startsWith(`${prefix}/`);

/**
 * True when a guard registered at `guard` (a full path, maybe with `:param`s or a
 * wildcard) may run before the route at `route`. Compared case-insensitively, as Express
 * matches, and from the literal prefix of each: a guard at `/todos/:id` runs before
 * `POST /todos/import` (`:id` matches `import`); a guard at `/users/:uid` before a router
 * mounted at `/users/:userId`; a guard at `/todos/import` before `/todos/:id`.
 *
 * `exact` (round 6, L2): a VERB registration (`app.get('/', home)`) runs only for paths
 * its own pattern matches, never for a subtree — it applies where some request matches
 * both patterns, asked of the real handler matcher (`routeMatch.matchRoute`). A wildcard
 * or other pattern the matcher cannot read on either side keeps the prefix test.
 */
export function guardApplies(route: string, guard: string, exact = false): boolean {
  if (exact && readablePattern(route) && readablePattern(guard)) return patternsOverlap(route.toLowerCase(), guard.toLowerCase());
  const r = route.toLowerCase();
  const g = literalPrefix(guard.toLowerCase());
  const rl = literalPrefix(r);
  return underPrefix(r, g) || (rl !== r && underPrefix(g, rl));
}

/** Literal segments and `:param`s the matcher reads — no wildcard, regex or odd parameter name. */
const readablePattern = (path: string): boolean =>
  !isPathPattern(path) && path.split('/').every((s) => !s.startsWith(':') || /^:[a-z_][a-z0-9_]{0,31}$/i.test(s));

/** Some request matches both (lower-cased) patterns: probe with each segment's literal side, `x` where both are params. */
function patternsOverlap(a: string, b: string): boolean {
  const [sa, sb] = [a.split('/').filter(Boolean), b.split('/').filter(Boolean)];
  if (sa.length !== sb.length) return false;
  const probe = `/${sa.map((x, i) => (!x.startsWith(':') ? x : !sb[i]!.startsWith(':') ? sb[i]! : 'x')).join('/')}`;
  return matchRoute(a, probe) !== null && matchRoute(b, probe) !== null;
}

/** A node that is a function literal (an inline handler or middleware). */
export const isFunctionNode = (node: AstNode | null): boolean =>
  node?.type === 'ArrowFunctionExpression' || node?.type === 'FunctionExpression';
