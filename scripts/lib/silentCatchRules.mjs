/**
 * The rules that decide whether a caught error goes anywhere.
 *
 * This module owns ONE thing: given a parsed source file, which nodes swallow an
 * error. It knows nothing about packages, baselines, or the exit code — those are
 * `../check-silent-catches.mjs`'s question — so the same rules can be
 * pointed at any source tree in the repository rather than copied per package.
 */
import { walk } from './oxcParse.mjs';

/** Stable ids, used as the baseline's per-rule keys. Renaming one resets its ratchet. */
export const RULES = /** @type {const} */ ([
  'empty-catch',
  'empty-promise-catch',
  'literal-promise-catch',
  'console-only',
  'durable-object-direct-report',
]);

/** Human-readable text for each rule id, shown once per failing rule. */
export const RULE_DESCRIPTIONS = {
  'empty-catch': 'catch clause with an empty body — the error reaches it and stops',
  'empty-promise-catch': 'empty `.catch(() => {})` callback — the rejection is discarded',
  'literal-promise-catch':
    '`.catch(() => null | false | undefined | "" | 0 | [] | {})` — the rejection is replaced by a '
    + 'stand-in value and its reason discarded; record why (a reporter, a refusal, a returned reason)',
  'console-only': 'caught error is written to the console only, never to a durable store',
  'durable-object-direct-report':
    'a Durable Object must report through `createDurableErrorReporter`; a bare '
    + '`reportCaughtError` resolves no runtime there and is dropped after its console line',
};

/**
 * @typedef {object} Violation
 * @property {typeof RULES[number]} rule
 * @property {string} file  Repo-relative, POSIX-separated.
 * @property {number} line  1-indexed.
 */

const isFunctionNode = (node) => node.type === 'ArrowFunctionExpression' || node.type === 'FunctionExpression';

/** A literal in the sense the old compiler-API rule used: any literal, or a template with no substitutions. */
const isLiteralExpression = (e) => e.type === 'Literal' || (e.type === 'TemplateLiteral' && e.expressions.length === 0);

/** A non-keyword literal: `0`, `''`, `/x/` — NOT `null` / `true` / `false`, which are keywords in the old reading. */
const isValueLiteral = (e) => isLiteralExpression(e) && !(e.type === 'Literal' && ['null', 'true', 'false'].includes(e.raw));

const isNumeric = (e) => e.type === 'Literal' && typeof e.value === 'number';

/**
 * A stand-in value with no information in it: a literal (`null`, `false`, `''`, `0`…),
 * `undefined`, `void 0`, or an EMPTY array/object — seen through parentheses and
 * `as`/`satisfies` casts (`() => [] as Row[]`).
 */
function isStandInLiteral(expression) {
  let e = expression;
  while (e.type === 'ParenthesizedExpression' || e.type === 'TSAsExpression' || e.type === 'TSSatisfiesExpression') {
    e = e.expression;
  }
  if (e.type === 'Identifier') return e.name === 'undefined';
  if (e.type === 'UnaryExpression' && e.operator === 'void') return isValueLiteral(e.argument);
  if (e.type === 'ArrayExpression') return e.elements.length === 0;
  if (e.type === 'ObjectExpression') return e.properties.length === 0;
  if (e.type === 'UnaryExpression' && ['-', '+', '!', '~'].includes(e.operator)) return isNumeric(e.argument);
  return isLiteralExpression(e);
}

/**
 * The explicit justification convention: a comment `// error-logging: <reason>` (or the block form) inside the
 * catch body, or inside the `.catch(...)` call, with a REAL reason: at least {@link MIN_REASON_LENGTH} characters
 * that are not a placeholder. A bare comment, `error-logging: x` or `error-logging: TODO` is not the marker.
 */
const JUSTIFICATION_MARKER = /(?:\/\/|\/\*)[\s*]*error-logging:([\s\S]*)$/;

/** The shortest reason that can say WHY swallowing is correct ("best effort" is 11). */
export const MIN_REASON_LENGTH = 10;

/**
 * A reason that only defers the question: the whole reason is `x`, `n/a`, `-`, `...` and the like, or it opens with
 * `todo` / `tbd` / `fixme` (`TODO: report this properly` is a promise, not a reason).
 */
const PLACEHOLDER_REASON = /^(?:[x\-.\s]+|n\/?a)$|^(?:todo|tbd|fixme)\b/i;

/** The reason text of the marker comment, with the block comment's closer and its leading `*` gutters removed. */
function markerReason(text) {
  const match = JUSTIFICATION_MARKER.exec(text);
  if (!match) return null;
  return match[1].replace(/\*\/\s*$/, '').replace(/\n[ \t]*\*?/g, ' ').replace(/\s+/g, ' ').trim();
}

/** Does `text` (one comment) carry the `error-logging:` marker with a real reason? */
export const hasJustification = (text) => {
  const reason = markerReason(text);
  return reason !== null && reason.length >= MIN_REASON_LENGTH && !PLACEHOLDER_REASON.test(reason);
};

/**
 * Is the source range `[start, end)` justified by a REAL comment carrying the marker — one that belongs to THIS
 * catch and not to a catch nested inside it? Comments come from the parser, so a `// error-logging: x` inside a
 * string or template literal is not one; `nested` are the ranges of inner catch clauses / promise `.catch(...)`
 * calls, whose own markers justify only themselves.
 */
function justifiedRange(parsed, start, end, nested) {
  return parsed.comments.some((c) =>
    c.start >= start && c.end <= end
    && !nested.some(([from, to]) => c.start >= from && c.end <= to)
    && hasJustification(parsed.text.slice(c.start, c.end)));
}

const isAnyFunction = (node) => isFunctionNode(node) || node.type === 'FunctionDeclaration';

const unwrap = (node) => {
  let e = node;
  while (e && (e.type === 'ParenthesizedExpression' || e.type === 'TSAsExpression' || e.type === 'TSNonNullExpression')) e = e.expression;
  return e;
};

/** Every name a binding pattern introduces (`a`, `{ a, b: c }`, `[a, ...r]`, `a = 1`). */
function bindingNames(pattern, out = new Set()) {
  if (!pattern) return out;
  switch (pattern.type) {
    case 'Identifier': out.add(pattern.name); break;
    case 'ObjectPattern': for (const p of pattern.properties) bindingNames(p.type === 'Property' ? p.value : p, out); break;
    case 'ArrayPattern': for (const e of pattern.elements) bindingNames(e, out); break;
    case 'AssignmentPattern': bindingNames(pattern.left, out); break;
    case 'RestElement': bindingNames(pattern.argument, out); break;
    case 'TSParameterProperty': bindingNames(pattern.parameter, out); break;
    default:
  }
  return out;
}

/** Does this statement list declare `name` (variable, function or class) at its own level? */
function statementsDeclare(statements, name) {
  return statements.some((raw) => {
    const s = raw.type === 'ExportNamedDeclaration' && raw.declaration ? raw.declaration : raw;
    if (s.type === 'VariableDeclaration') return s.declarations.some((d) => bindingNames(d.id).has(name));
    return (s.type === 'FunctionDeclaration' || s.type === 'ClassDeclaration') && s.id?.name === name;
  });
}

/** Does this node open a scope of its own that declares `name`? (A shadow: tests inside it are about another variable.) */
function scopeDeclares(node, name) {
  switch (node.type) {
    case 'BlockStatement': case 'StaticBlock': case 'Program': return statementsDeclare(node.body, name);
    case 'CatchClause': return bindingNames(node.param).has(name);
    case 'ForStatement': return node.init?.type === 'VariableDeclaration' && node.init.declarations.some((d) => bindingNames(d.id).has(name));
    case 'ForInStatement': case 'ForOfStatement':
      return node.left.type === 'VariableDeclaration' && node.left.declarations.some((d) => bindingNames(d.id).has(name));
    case 'SwitchStatement': return node.cases.some((c) => statementsDeclare(c.consequent, name));
    default: return false;
  }
}

/**
 * Where is `name` (as seen from the call at the end of `ancestors`) declared, and which source ranges come AFTER that
 * declaration in the same scope? Returns the list of root nodes a test must appear under, or null when no enclosing
 * scope declares it (a global or an import — nothing in this file can have tested the body).
 */
function regionAfterDeclaration(callNode, ancestors, name) {
  for (let i = ancestors.length - 1; i >= 0; i -= 1) {
    const scope = ancestors[i];
    const child = ancestors[i + 1] ?? callNode;
    if (isAnyFunction(scope) && scope.params.some((p) => bindingNames(p).has(name))) return [scope.body];
    if ((scope.type === 'BlockStatement' || scope.type === 'Program' || scope.type === 'StaticBlock') && statementsDeclare(scope.body, name)) {
      const childIndex = scope.body.indexOf(child);
      const declIndex = scope.body.findIndex((raw) => statementsDeclare([raw], name));
      if (declIndex !== -1 && childIndex !== -1 && declIndex <= childIndex) return scope.body.slice(declIndex + 1);
    }
    if (scope.type === 'CatchClause' && bindingNames(scope.param).has(name)) return [scope.body];
    if ((scope.type === 'ForOfStatement' || scope.type === 'ForInStatement') && scopeDeclares(scope, name)) return [scope.body];
    if (scope.type === 'ForStatement' && scopeDeclares(scope, name)) return [scope.test, scope.update, scope.body].filter(Boolean);
  }
  return null;
}

/**
 * `name` as the guarded subject of a test: `.ok` (`!name.ok`, `name?.ok`) always counts; falsiness of the value
 * itself (`!name`, `if (name)`, `name ? …`, `name && …`) counts only when `allowTruthiness` — truthiness of a
 * response object says nothing about its BODY. The walk never enters a nested function (other than one holding the
 * call) or a nested scope that redeclares `name`: a test there is about a different variable.
 */
function testsVariable(roots, name, allowTruthiness, ancestorsOfCall) {
  let tested = false;
  const isName = (n) => {
    const e = unwrap(n);
    return e?.type === 'Identifier' && e.name === name;
  };
  for (const root of roots) {
    if (tested) break;
    walk(root, (node) => {
      if (tested) return false;
      if (!ancestorsOfCall.includes(node) && (isAnyFunction(node) || scopeDeclares(node, name))) return false;
      if (node.type === 'MemberExpression' && !node.computed && node.property.type === 'Identifier'
        && node.property.name === 'ok' && isName(node.object)) tested = true;
      else if (allowTruthiness) {
        if (node.type === 'UnaryExpression' && node.operator === '!' && isName(node.argument)) tested = true;
        else if ((node.type === 'IfStatement' || node.type === 'ConditionalExpression') && isName(node.test)) tested = true;
        else if (node.type === 'LogicalExpression' && isName(node.left)) tested = true;
      }
      return undefined;
    });
  }
  return tested;
}

/**
 * The checked-response fallbacks, kept SYNTACTIC and conservative:
 *   `x.json().catch(() => ({}))` / `x.text().catch(() => '')`   — an `x.ok` test after x's declaration
 *   `const res = await fetch(…).catch(() => null)`             — `res` (falsiness or `.ok`) tested after its declaration
 * The test must sit in the declaring scope AFTER the declaration, and is never looked for in a nested function or
 * a shadowing block. The failure is then handled, not swallowed.
 */
function isCheckedResponseFallback(callNode, ancestors) {
  const source = unwrap(callNode.callee.object);
  if (!source || source.type !== 'CallExpression') return false;
  let name = null;
  let allowTruthiness = false;
  const callee = source.callee;
  if (callee.type === 'MemberExpression' && !callee.computed && callee.property.type === 'Identifier'
    && (callee.property.name === 'json' || callee.property.name === 'text')
    && source.arguments.length === 0 && callee.object.type === 'Identifier') {
    name = callee.object.name;
  } else if (callee.type === 'Identifier' && callee.name === 'fetch') {
    let i = ancestors.length - 1;
    while (i >= 0 && (ancestors[i].type === 'AwaitExpression' || ancestors[i].type === 'ParenthesizedExpression')) i -= 1;
    const declarator = ancestors[i];
    if (declarator?.type === 'VariableDeclarator' && declarator.id.type === 'Identifier') {
      name = declarator.id.name;
      allowTruthiness = true;
    }
  }
  if (!name) return false;
  const roots = regionAfterDeclaration(callNode, ancestors, name);
  if (!roots) return false;
  return testsVariable(roots, name, allowTruthiness, ancestors);
}

/** `.catch(<callback>)` — the promise form of a catch clause. */
function promiseCatchCallback(node) {
  if (!node || node.type !== 'CallExpression') return null;
  const callee = node.callee;
  if (callee.type !== 'MemberExpression' || callee.computed || callee.property.type !== 'Identifier') return null;
  if (callee.property.name !== 'catch') return null;
  return node.arguments[0] ?? null;
}

/**
 * @param {import('./oxcParse.mjs').ParsedModule} parsed From `loadParser(repoRoot)(file, text)`.
 * @param {string} relativePath Repo-relative, POSIX-separated — used in output and rule scoping.
 * @param {(rule: typeof RULES[number], relativePath: string) => boolean} [isExempt]
 * @returns {Violation[]}
 */
export function findSilentCatches(parsed, relativePath, isExempt) {
  /** @type {Violation[]} */
  const violations = [];
  const exempt = (rule) => isExempt?.(rule, relativePath) === true;
  const at = (node) => ({ file: relativePath, line: parsed.lineOf(node.start) });

  /** The ranges of catch clauses and promise `.catch(...)` calls nested inside `roots` (the outer one's own parts excluded). */
  const nestedCatchRanges = (roots) => {
    const ranges = [];
    for (const root of roots) {
      walk(root, (inner) => {
        if (inner.type === 'CatchClause') ranges.push([inner.start, inner.end]);
        else if (promiseCatchCallback(inner)) ranges.push([inner.callee.property.start, inner.end]);
      });
    }
    return ranges;
  };
  /** Is this catch clause's body justified by a marker of its own? */
  const clauseJustified = (clause) =>
    justifiedRange(parsed, clause.body.start, clause.body.end, nestedCatchRanges([clause.body]));
  /** Is this promise `.catch(...)` call (property name to closing paren) justified by a marker of its own? */
  const promiseCatchJustified = (call) =>
    justifiedRange(parsed, call.callee.property.start, call.end, nestedCatchRanges(call.arguments));

  walk(parsed.program, (node, ancestors) => {
    if (!exempt('empty-catch') && node.type === 'CatchClause' && node.body.body.length === 0
      && !clauseJustified(node)) {
      violations.push({ rule: 'empty-catch', ...at(node) });
    }

    const callback = promiseCatchCallback(node);
    const justifiedPromiseCatch = callback ? promiseCatchJustified(node) : false;

    if (
      !exempt('empty-promise-catch') && callback && !justifiedPromiseCatch
      && isFunctionNode(callback) && callback.body.type === 'BlockStatement' && callback.body.body.length === 0
    ) {
      violations.push({ rule: 'empty-promise-catch', ...at(node) });
    }

    if (
      !exempt('literal-promise-catch')
      && callback
      && !justifiedPromiseCatch
      && callback.type === 'ArrowFunctionExpression'
      && callback.body.type !== 'BlockStatement'
      && isStandInLiteral(callback.body)
      && !isCheckedResponseFallback(node, ancestors)
    ) {
      violations.push({ rule: 'literal-promise-catch', ...at(node) });
    }

    if (
      !exempt('console-only')
      && node.type === 'CallExpression'
      && node.callee.type === 'MemberExpression'
      && !node.callee.computed
      && node.callee.object.type === 'Identifier'
      && node.callee.object.name === 'console'
      && node.callee.property.type === 'Identifier'
      && (node.callee.property.name === 'error' || node.callee.property.name === 'warn')
    ) {
      for (let i = ancestors.length - 1; i >= 0; i -= 1) {
        const current = ancestors[i];
        const inPromiseCatch = isFunctionNode(current) && promiseCatchCallback(ancestors[i - 1]) === current;
        if (current.type === 'CatchClause' || inPromiseCatch) {
          const justified = current.type === 'CatchClause'
            ? clauseJustified(current)
            : promiseCatchJustified(ancestors[i - 1]);
          if (!justified) violations.push({ rule: 'console-only', ...at(node) });
          break;
        }
      }
    }

    if (
      !exempt('durable-object-direct-report')
      && /DO\.ts$/.test(relativePath)
      && node.type === 'CallExpression'
      && node.callee.type === 'Identifier'
      && node.callee.name === 'reportCaughtError'
    ) {
      violations.push({ rule: 'durable-object-direct-report', ...at(node) });
    }
  });

  return violations;
}
