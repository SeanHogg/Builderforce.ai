/**
 * `fetch` in a server route → a `connector` step, ONLY when the URL is an action of a
 * connector the workspace has connected. Anything else (an arbitrary external API, a
 * computed URL, an option the rules cannot read) needs the agent: a handler calls the
 * outside world only through a connector, which carries the credentials and the audit.
 */

import { argsOf, calleeOf, identifierName, memberPath, stringValue, unwrap, type AstNode } from './ast';
import { isPlainObject, needs, stepId, type Interp } from './classifyInterp';

/** Converts an expression to a JSON value (classify.ts's `convert`), passed in to avoid a cycle. */
type Convert = (it: Interp, raw: unknown) => unknown;

/** `r.json()` on a bound fetch response → the connector step's data. */
export function fetchJson(it: Interp, call: AstNode): string | null {
  const path = memberPath(calleeOf(call));
  const id = path?.length === 2 && path[1] === 'json' ? it.fetches.get(path[0]!) : undefined;
  return id ? `{{steps.${id}}}` : null;
}

/** A path segment from a URL literal; a malformed escape is not something a rule guesses at. */
function decodeOrRefuse(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return needs('outbound-fetch');
  }
}

/**
 * `method` and the JSON body of `fetch(url, { method, body: JSON.stringify(x), headers })`.
 * `headers` are not carried over: the connector authenticates with the workspace's
 * connected account instead, which is why a handler with a connector step is written
 * only once a person approves it (every rule route needs approval, `classify.classifyRoute`).
 */
function fetchOptions(it: Interp, raw: unknown, convert: Convert): { method: string; input: Record<string, unknown> } {
  const opts = unwrap(raw);
  let method = 'GET';
  let input: Record<string, unknown> = {};
  if (!opts) return { method, input };
  if (opts.type !== 'ObjectExpression') needs('outbound-fetch');
  for (const prop of (opts.properties as AstNode[]) ?? []) {
    const key = identifierName(prop.key) ?? stringValue(prop.key);
    if (key === 'method') method = (stringValue(prop.value) ?? needs('outbound-fetch')).toUpperCase();
    else if (key === 'body') {
      const body = unwrap(prop.value);
      const isStringify = body?.type === 'CallExpression' && memberPath(calleeOf(body))?.join('.') === 'JSON.stringify';
      const value = isStringify ? convert(it, argsOf(body!)[0]) : needs('outbound-fetch');
      input = isPlainObject(value) ? value : needs('outbound-fetch');
    } else if (key !== 'headers') needs('outbound-fetch');
  }
  return { method, input };
}

/**
 * `await fetch('<literal>', { method, body: JSON.stringify(x) })` → a connector step,
 * when one matches. Returns the step's id (unique in the handler: `call`, `call2`, …).
 */
export function fetchToConnector(it: Interp, call: AstNode, convert: Convert): string {
  const url = stringValue(argsOf(call)[0]) ?? needs('outbound-fetch');
  const { method, input } = fetchOptions(it, argsOf(call)[1], convert);
  for (const connector of it.connectors) {
    const base = connector.baseUrl.replace(/\/+$/, '');
    if (base.includes('{{') || !url.startsWith(`${base}/`) || url.includes('?')) continue;
    const rest = url.slice(base.length);
    for (const action of connector.actions) {
      if (action.method.toUpperCase() !== method) continue;
      const names: string[] = [];
      const pattern = new RegExp(`^${action.path.replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\{(\w+)\}/g, (_m, n: string) => {
        names.push(n);
        return '([^/]+)';
      })}$`);
      const m = pattern.exec(rest);
      if (!m) continue;
      names.forEach((n, i) => { input[n] = decodeOrRefuse(m[i + 1]!); });
      const id = stepId(it, 'call');
      it.steps.push({ kind: 'connector', id, connector: connector.key, action: action.key, input });
      return id;
    }
  }
  return needs('outbound-fetch');
}
