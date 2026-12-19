/**
 * Classify each detected route: convertible by RULE, needs the AGENT, or can never
 * run on a hosted site — deterministic, no model call.
 *
 *   rule         `res.json(<literal>)` / `c.json(<literal>)`          → static json
 *                json built from `req.params|query|body` / `c.req.*`  → templated json
 *                an in-memory array store `todos`: read → `data`, `push` → `dataWrite`,
 *                both on the conversion-owned collection `srv-todos` — never on a
 *                same-named collection the site already had (H1)
 *                `fetch(<url>)` → `connector`, ONLY when the URL is an action of a
 *                connector the workspace has connected
 *   needsAgent   anything else a handler could still express, with a reason code —
 *                including any route behind middleware (H2)
 *   unsupported  a blocker (`ws`, `setInterval`, a database driver, …), a path no
 *                handler can serve, or a route outside `/api` (the only prefix a
 *                hosted site routes to handlers)
 * EVERY rule route waits for approval (round 7): it is written only once a person
 * approves its JSON, beside the guards detection found in front of it (`guards`; none
 * means it is public once live). Every rule document is also parsed and
 * contract-run before it is offered (`validateProposal.validateRuleRoute`).
 *
 * The rule set is deliberately narrow: a rule that guesses wrong ships a handler
 * that answers differently from the code it replaced, which is worse than asking
 * the agent. Every refusal names WHY, from a closed vocabulary the panel translates.
 */

import { MAX_EXECUTED_STEPS } from '../handlerRuntime';
import { conversionCollectionName } from '../../ide/collectionName';
import { isEmailKey } from '../../ide/handlerRecordPayload';
import { argsOf, calleeOf, identifierName, isNode, memberPath, memberProperty, stringValue, textOf, unwrap, walk, type AstNode } from './ast';
import { fetchJson, fetchToConnector } from './classifyFetch';
import {
  FETCH_RESPONSE, hasTemplate, isPlainObject, isWholeTemplate, NeedsAgent, needs, stepId,
  type ConnectorTarget, type Interp,
} from './classifyInterp';
import { BLOCKED_GLOBALS } from './detectHelpers';
import type { DetectedRoute } from './detectResult';
import { handlerNameFor, handlerRouteFor, sampleRequestFor } from './naming';
import { CLASSIFIER_VERSION, type ClassifiedRoute, type ConversionOutcome } from './types';

export type { ConnectorTarget } from './classifyInterp';

const SNIPPET_MAX = 1_500;
const JSON_TYPE = 'application/json; charset=utf-8';

/** The conversion-owned collection a store lives in (`todos` → `srv-todos`). */
function useStore(it: Interp, name: string): string {
  if (it.store && it.store !== name) needs('multiple-stores');
  const collection = conversionCollectionName(name) ?? needs('computation');
  it.store = name;
  return collection;
}

/**
 * Read the whole store into `steps.rows` (once) and return its template. A converted
 * read returns at most 100 records, oldest first — the order the array kept them in
 * (`listSiteRecordsForHandler` orders a `srv-` collection by insertion).
 */
function readStore(it: Interp, name: string): string {
  const collection = useStore(it, name);
  if (!it.steps.some((s) => s.id === 'rows')) it.steps.push({ kind: 'data', id: 'rows', collection, limit: 100 });
  return '{{steps.rows.records}}';
}

/** Property names must fit one handler template segment. Ingress header keys all contain hyphens. */
const templateSegment = (key: string): boolean => /^\w+$/.test(key);

/** A request read, by framework, as a template; null when `path` is not one. */
function requestTemplate(it: Interp, path: string[]): string | null {
  if (!it.req || path[0] !== it.req) return null;
  const [, area, ...rest] = path;
  if (area === 'body') return rest.length ? `{{body.${rest.join('.')}}}` : '{{body}}';
  if (area === 'params') return rest.length === 1 ? `{{params.${rest[0]!.toLowerCase()}}}` : rest.length ? null : '{{params}}';
  if (area === 'query' && rest.length === 1) return `{{query.${rest[0]}}}`;
  return null;
}

/** Hono request fields supported by the handler template grammar. */
function honoRequestCall(it: Interp, call: AstNode): string | null {
  const path = memberPath(calleeOf(call));
  if (!it.ctx || !path || path.length !== 3 || path[0] !== it.ctx || path[1] !== 'req') return null;
  const arg = stringValue(argsOf(call)[0]);
  if (arg !== null && !templateSegment(arg)) return needs('computation');
  switch (path[2]) {
    case 'param': return argsOf(call).length === 0 ? '{{params}}' : arg === null ? null : `{{params.${arg.toLowerCase()}}}`;
    case 'query': return arg === null ? null : `{{query.${arg}}}`;
    case 'json': case 'parseBody': return '{{body}}';
    default: return null;
  }
}

/** `STORE.find((t) => t.field === <request value>)` → a filtered read. */
function findInStore(it: Interp, call: AstNode): string | null {
  const callee = calleeOf(call);
  if (callee?.type !== 'MemberExpression' || memberProperty(callee) !== 'find') return null;
  const store = identifierName(callee.object);
  if (!store || !it.route.stores.has(store)) return null;
  const fn = unwrap(argsOf(call)[0]);
  const param = fn?.type === 'ArrowFunctionExpression' ? identifierName((fn.params as unknown[])?.[0]) : null;
  const test = unwrap(fn?.body);
  if (!param || test?.type !== 'BinaryExpression' || !['===', '=='].includes(test.operator as string)) needs('computation');
  const sides = [test!.left, test!.right].map((s) => memberPath(s));
  const fieldSide = sides.findIndex((p) => p?.length === 2 && p[0] === param);
  if (fieldSide < 0) needs('computation');
  const field = sides[fieldSide]![1]!;
  // The record id is the datastore's, not a payload field: a find by `id` cannot be a filter.
  if (field === 'id') needs('computation');
  // Round 7, M4: a handler read never hands back an email-named key (`handlerRecordPayload`
  // strips it), so a find-by-email cannot be a rule — and must not become one.
  if (isEmailKey(field)) needs('email-lookup');
  const value = convert(it, fieldSide === 0 ? test!.right : test!.left);
  if (!isWholeTemplate(value)) needs('computation');
  const collection = useStore(it, store);
  const id = stepId(it, 'row');
  it.steps.push({ kind: 'data', id, collection, limit: 1, matchField: field, matchValue: value });
  return `{{steps.${id}.records[0]}}`;
}

/** Convert an expression into a JSON value whose strings may be templates. */
function convert(it: Interp, raw: unknown): unknown {
  const node = unwrap(raw);
  if (!node) return needs('computation');
  switch (node.type) {
    case 'Literal': {
      if (typeof node.value === 'string' && node.value.includes('{{')) return needs('computation');
      if (node.value === null || ['string', 'number', 'boolean'].includes(typeof node.value)) return node.value;
      return needs('computation');
    }
    case 'TemplateLiteral': {
      const quasis = (node.quasis as AstNode[]) ?? [];
      const exprs = (node.expressions as AstNode[]) ?? [];
      let out = '';
      quasis.forEach((q, i) => {
        const cooked = (q.value as { cooked?: string }).cooked ?? '';
        if (cooked.includes('{{')) needs('computation');
        out += cooked;
        if (i < exprs.length) {
          const v = convert(it, exprs[i]);
          out += isWholeTemplate(v) ? v : ['string', 'number', 'boolean'].includes(typeof v) ? String(v) : needs('computation');
        }
      });
      return out;
    }
    case 'ObjectExpression': {
      const out: Record<string, unknown> = {};
      for (const prop of (node.properties as AstNode[]) ?? []) {
        if (prop.type === 'SpreadElement') return needs('spread');
        if (prop.kind !== 'init' || prop.method === true) return needs('computation');
        const key = prop.computed === true ? stringValue(prop.key) : identifierName(prop.key) ?? stringValue(prop.key);
        if (key === null) return needs('computation');
        out[key] = convert(it, prop.value);
      }
      return out;
    }
    case 'ArrayExpression':
      return ((node.elements as unknown[]) ?? []).map((el) => (isNode(el) && el.type === 'SpreadElement' ? needs('spread') : convert(it, el)));
    case 'Identifier': {
      const name = node.name as string;
      // A bound fetch response is only readable through `.json()` (fetchJson).
      if (it.aliases.has(name)) return it.aliases.get(name) === FETCH_RESPONSE ? needs('outbound-fetch') : it.aliases.get(name);
      if (it.route.stores.has(name)) return readStore(it, name);
      return name === 'undefined' ? null : needs('computation');
    }
    case 'MemberExpression': {
      const path = memberPath(node) ?? needs('computation');
      if (!path.slice(1).every(templateSegment)) return needs('computation');
      const fromRequest = requestTemplate(it, path);
      if (fromRequest) return fromRequest;
      const head = it.aliases.get(path[0]!);
      if (isWholeTemplate(head) && path.length > 1) return `${head.slice(0, -2)}.${path.slice(1).join('.')}}}`;
      return needs('computation');
    }
    case 'AwaitExpression':
      return convert(it, node.argument);
    case 'CallExpression':
      return honoRequestCall(it, node) ?? findInStore(it, node) ?? fetchJson(it, node) ?? needs('computation');
    default:
      return needs('computation');
  }
}

/** A value as a response — an object is json; a whole template or a plain literal is json text. */
function respondWith(value: unknown, status: number | undefined): Record<string, unknown> {
  if (isPlainObject(value)) return { kind: 'json', body: value, ...(status && status !== 200 ? { status } : {}) };
  if (status && status !== 200) return needs('unsupported-response');
  if (isWholeTemplate(value)) {
    // Text templates emit strings without JSON quoting. Only pass through whole
    // request objects, connector results, record lists and individual records.
    if (!/^\{\{(?:body|steps\.\w+(?:\.records(?:\[0\])?)?)\}\}$/.test(value)) return needs('unsupported-response');
    return { kind: 'text', contentType: JSON_TYPE, text: value };
  }
  if (hasTemplate(value)) return needs('unsupported-response');
  return { kind: 'text', contentType: JSON_TYPE, text: JSON.stringify(value) };
}

function textResponse(value: unknown, status: number | undefined, contentType?: string): Record<string, unknown> {
  if (typeof value !== 'string' || (status && status !== 200)) return needs('unsupported-response');
  return { kind: 'text', text: value, ...(contentType ? { contentType } : {}) };
}

/** The response a statement sends, or null when it sends none. */
function responseOf(it: Interp, raw: unknown): Record<string, unknown> | null {
  const node = unwrap(raw);
  if (node?.type !== 'CallExpression') return null;
  const callee = calleeOf(node);
  if (callee?.type !== 'MemberExpression') return null;
  const verb = memberProperty(callee);
  const args = argsOf(node);
  const statusArg = (n: unknown) => {
    const s = unwrap(n);
    return s?.type === 'Literal' && typeof s.value === 'number' ? s.value : needs('unsupported-response');
  };
  if (it.ctx && identifierName(callee.object) === it.ctx) {
    const status = args[1] ? statusArg(args[1]) : undefined;
    if (verb === 'json') return respondWith(convert(it, args[0]), status);
    if (verb === 'text') return textResponse(convert(it, args[0]), status);
    if (verb === 'html') return textResponse(convert(it, args[0]), status, 'text/html; charset=utf-8');
    if (verb === 'body' && unwrap(args[0])?.type === 'Literal' && unwrap(args[0])!.value === null) return { kind: 'empty', status: status ?? 204 };
    if (verb === 'notFound') return { kind: 'empty', status: 404 };
    return null;
  }
  if (!it.res) return null;
  let target = unwrap(callee.object);
  let status: number | undefined;
  if (target?.type === 'CallExpression' && memberProperty(calleeOf(target) ?? target) === 'status') {
    status = statusArg(argsOf(target)[0]);
    target = unwrap(calleeOf(target)!.object);
  }
  if (identifierName(target) !== it.res) return null;
  switch (verb) {
    case 'json': return respondWith(args[0] ? convert(it, args[0]) : null, status);
    case 'send': {
      const value = args[0] ? convert(it, args[0]) : '';
      return typeof value === 'string' && !isWholeTemplate(value) ? textResponse(value, status, 'text/html; charset=utf-8') : respondWith(value, status);
    }
    case 'end': return { kind: 'empty', status: status ?? 200 };
    case 'sendStatus': return { kind: 'empty', status: statusArg(args[0]) };
    default: return needs('unsupported-response');
  }
}

function interpretStatement(it: Interp, stmt: AstNode): void {
  if (it.respond) needs('control-flow'); // code after the response
  if (stmt.type === 'EmptyStatement') return;
  if (stmt.type === 'VariableDeclaration') {
    for (const d of (stmt.declarations as AstNode[]) ?? []) {
      const name = identifierName(d.id) ?? needs('computation');
      const init = unwrap(d.init);
      const awaited = init?.type === 'AwaitExpression' ? unwrap(init.argument) : init;
      if (awaited?.type === 'CallExpression' && identifierName(calleeOf(awaited)) === 'fetch') {
        it.fetches.set(name, fetchToConnector(it, awaited, convert));
        it.aliases.set(name, FETCH_RESPONSE);
      } else {
        it.aliases.set(name, convert(it, init));
      }
    }
    return;
  }
  if (stmt.type === 'ReturnStatement') {
    it.respond = responseOf(it, stmt.argument) ?? needs('unsupported-response');
    return;
  }
  if (stmt.type !== 'ExpressionStatement') return needs('control-flow');
  const expr = unwrap(stmt.expression);
  const call = expr?.type === 'AwaitExpression' ? unwrap(expr.argument) : expr;
  const callee = call?.type === 'CallExpression' ? calleeOf(call) : null;
  const store = callee?.type === 'MemberExpression' && memberProperty(callee) === 'push' ? identifierName(callee.object) : null;
  if (store && it.route.stores.has(store)) {
    const args = argsOf(call!);
    if (args.length !== 1) needs('computation');
    const record = convert(it, args[0]);
    if (!isPlainObject(record) && !isWholeTemplate(record)) needs('computation');
    it.steps.push({ kind: 'dataWrite', id: stepId(it, 'saved'), collection: useStore(it, store), record });
    return;
  }
  it.respond = responseOf(it, call) ?? needs('computation');
}

function interpret(it: Interp, handler: AstNode): void {
  const body = unwrap(handler.body);
  if (body?.type !== 'BlockStatement') {
    it.respond = responseOf(it, body) ?? needs('unsupported-response');
    return;
  }
  for (const raw of (body.body as unknown[]) ?? []) {
    const stmt = unwrap(raw);
    if (stmt) interpretStatement(it, stmt);
  }
  if (!it.respond) needs('unsupported-response');
  if (it.steps.length > MAX_EXECUTED_STEPS) needs('computation');
}

/** Classify one detected route. */
export function classifyRoute(route: DetectedRoute, connectors: readonly ConnectorTarget[]): ClassifiedRoute {
  const { framework, handler, call, source, pathIssue, blockedNames } = route;
  const base = {
    method: route.method, path: route.path, params: route.params, file: route.file, line: route.line, bodyHash: route.bodyHash, order: route.order,
    // Round 7: what the approval panel shows (the guards found), and what ordering needs (a terminal route).
    guards: route.guards, terminal: route.terminal,
  };
  const snippet = textOf(source, call).slice(0, SNIPPET_MAX);
  const done = (outcome: ConversionOutcome): ClassifiedRoute => ({ ...base, outcome, snippet });

  if (pathIssue) return done({ status: 'unsupported', reason: pathIssue });
  const handlerRoute = handlerRouteFor(route.path);
  if (handlerRoute === null) return done({ status: 'unsupported', reason: 'outside-api-path' });
  if (handler) {
    let blocked: ConversionOutcome | null = null;
    walk(handler, (n) => {
      const name = n.type === 'Identifier' ? (n.name as string) : null;
      const kind = name ? blockedNames.get(name) ?? BLOCKED_GLOBALS.get(name) : undefined;
      if (!blocked && kind) blocked = { status: 'unsupported', reason: kind };
    });
    if (blocked) return done(blocked);
  }

  const handlerName = handlerNameFor(route.method, handlerRoute);
  const sample = sampleRequestFor(route.method, handlerRoute);
  // H2: converting only the final function would drop the auth / validation in front of it.
  if (route.middleware) return done({ status: 'needsAgent', reason: 'middleware', handlerName, sample });
  if (!handler) return done({ status: 'needsAgent', reason: 'computation', handlerName, sample });

  const params = ((handler.params as unknown[]) ?? []).map((p) => identifierName(p));
  const it: Interp = {
    route, connectors, aliases: new Map(), fetches: new Map(), steps: [], store: null, respond: null,
    req: framework === 'express' ? params[0] ?? null : null,
    res: framework === 'express' ? params[1] ?? null : null,
    ctx: framework === 'hono' ? params[0] ?? null : null,
  };
  try {
    interpret(it, handler);
  } catch (error) {
    if (error instanceof NeedsAgent) return done({ status: 'needsAgent', reason: error.reason, handlerName, sample });
    throw error;
  }
  const document: Record<string, unknown> = {
    name: handlerName,
    route: handlerRoute,
    method: route.method,
    verify: 'none',
    description: `Converted from ${route.file}:${route.line}`,
    steps: it.steps,
    respond: it.respond,
    source: { file: route.file, line: route.line, bodyHash: route.bodyHash, by: 'rule', classifier: CLASSIFIER_VERSION },
  };
  // Round 7: NO converted route goes live without a person's approval — a static,
  // respond-only one included: the panel shows whether anything guarded it on the server.
  return done({ status: 'rule', handlerName, document, sample });
}
