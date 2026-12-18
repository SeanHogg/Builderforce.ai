/**
 * The few oxc ESTree reads server conversion needs — one place, so `detect.ts` and
 * `classify.ts` read the tree the same way.
 *
 * The tree comes from the API's oxc binding (`application/runtime/oxcParse.ts`),
 * never the TypeScript compiler API. Wrapper nodes that only change how an
 * expression is WRITTEN (`(x)`, `x as T`, `x!`, `x satisfies T`) are looked
 * through everywhere, so `(app as Express).get(…)` is the same call as
 * `app.get(…)`.
 */

export interface AstNode {
  type: string;
  start: number;
  end: number;
  [key: string]: unknown;
}

export const isNode = (value: unknown): value is AstNode =>
  typeof value === 'object' && value !== null && typeof (value as AstNode).type === 'string';

const TRANSPARENT = new Set([
  'ParenthesizedExpression', 'TSAsExpression', 'TSNonNullExpression', 'TSSatisfiesExpression',
  'TSTypeAssertion', 'ChainExpression',
]);

/** Look through wrappers that do not change what an expression IS. */
export function unwrap(node: unknown): AstNode | null {
  let current = isNode(node) ? node : null;
  while (current && TRANSPARENT.has(current.type)) {
    const inner = current.expression;
    current = isNode(inner) ? inner : null;
  }
  return current;
}

/** Child nodes of `node`, in source order. */
export function childrenOf(node: AstNode): AstNode[] {
  const out: AstNode[] = [];
  for (const [key, value] of Object.entries(node)) {
    if (key === 'parent') continue;
    if (Array.isArray(value)) {
      for (const item of value) if (isNode(item)) out.push(item);
    } else if (isNode(value)) {
      out.push(value);
    }
  }
  return out;
}

/** Depth-first visit of every node under (and including) `root`. */
export function walk(root: AstNode, visit: (node: AstNode) => void): void {
  const stack: AstNode[] = [root];
  while (stack.length) {
    const node = stack.pop()!;
    visit(node);
    const kids = childrenOf(node);
    for (let i = kids.length - 1; i >= 0; i--) stack.push(kids[i]!);
  }
}

/** 1-based line of a source offset. */
export function lineOf(source: string, offset: number): number {
  let line = 1;
  const end = Math.min(offset, source.length);
  for (let i = 0; i < end; i++) if (source.charCodeAt(i) === 10) line++;
  return line;
}

/** The value of a string literal, or a template literal with no expressions; else null. */
export function stringValue(node: unknown): string | null {
  const n = unwrap(node);
  if (!n) return null;
  if (n.type === 'Literal' && typeof n.value === 'string') return n.value;
  if (n.type === 'TemplateLiteral' && Array.isArray(n.expressions) && n.expressions.length === 0) {
    const quasi = (n.quasis as AstNode[] | undefined)?.[0];
    const cooked = (quasi?.value as { cooked?: unknown } | undefined)?.cooked;
    return typeof cooked === 'string' ? cooked : null;
  }
  return null;
}

/** The name of an identifier node, or null. */
export function identifierName(node: unknown): string | null {
  const n = unwrap(node);
  return n?.type === 'Identifier' && typeof n.name === 'string' ? n.name : null;
}

/**
 * The property name a member expression reads: `a.b` and `a['b']` both give `b`;
 * a computed non-literal (`a[k]`) gives null.
 */
export function memberProperty(node: AstNode): string | null {
  if (node.type !== 'MemberExpression') return null;
  if (node.computed === true) return stringValue(node.property);
  return identifierName(node.property);
}

/**
 * A member chain as names — `req.params.id` → `['req', 'params', 'id']`. Null for
 * anything that is not a plain identifier followed by static property reads.
 */
export function memberPath(node: unknown): string[] | null {
  const n = unwrap(node);
  if (!n) return null;
  if (n.type === 'Identifier') return typeof n.name === 'string' ? [n.name] : null;
  if (n.type !== 'MemberExpression') return null;
  const head = memberPath(n.object);
  const prop = memberProperty(n);
  return head && prop !== null ? [...head, prop] : null;
}

/** `callee` of a call/new expression, unwrapped. */
export const calleeOf = (node: AstNode): AstNode | null => unwrap(node.callee);

/** Arguments of a call/new expression. */
export const argsOf = (node: AstNode): AstNode[] =>
  Array.isArray(node.arguments) ? (node.arguments as unknown[]).filter(isNode) : [];

/** Text of a node in its source. */
export const textOf = (source: string, node: AstNode): string => source.slice(node.start, node.end);
