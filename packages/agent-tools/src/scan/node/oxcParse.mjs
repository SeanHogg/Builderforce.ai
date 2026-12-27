/**
 * The ONE syntax parser the guard scripts use: oxc (`oxc-parser`), never the TypeScript JS API
 * (TypeScript 7 ships none). It returns an ESTree AST (with the TS-ESTree extensions for type syntax).
 *
 * The repository is a set of separately installed packages with no root `node_modules`, so a script
 * at the repo root borrows `oxc-parser` from whichever package installed it — the same pinned
 * version (0.161.0) the Worker's wasm build and the editor run.
 *
 * This module owns three things: loading the parser, walking a tree, and turning an offset into a
 * line. What a guard FINDS in the tree is the guard's question.
 */
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

/** Packages that declare `oxc-parser`, ordered by how likely each is to be installed where guards run. */
const PARSER_HOSTS = ['api', 'packages/code', 'clients/vscode/analyzers', 'frontend'];

/**
 * @typedef {object} ParsedModule
 * @property {any} program The ESTree `Program`.
 * @property {{ type: string, value: string, start: number, end: number }[]} comments Every real comment, in source order
 *   (a `//` inside a string literal is not one).
 * @property {string} text The source text.
 * @property {(offset: number) => number} lineOf 1-indexed line of a character offset.
 * @property {ParseError[]} errors The errors oxc RECOVERED from: the tree is complete but for the broken spans. Empty for a
 *   clean file. (An unrecoverable parse, which leaves an empty program, throws instead: see {@link parseFailure}.)
 */

/**
 * @typedef {object} ParseError
 * @property {string} message
 * @property {number} line 1-indexed line of the error's first label, or 0 when oxc gave no position.
 */

/**
 * The error a parse must THROW, or null. oxc never throws on bad syntax: it returns `errors` with whatever program it
 * could recover. When nothing was recovered (an empty program body) and there are errors, every guard would walk an
 * empty tree and report the file clean, which is a silent pass, so the parse fails instead, naming the file and the
 * first error.
 *
 * @param {string} file
 * @param {{ program: any, errors?: { message: string }[] }} result oxc's `parseSync` result.
 * @param {ParseError[]} errors The same errors, resolved to lines.
 * @returns {Error | null}
 */
export function parseFailure(file, result, errors) {
  if (errors.length === 0 || (result.program?.body?.length ?? 0) > 0) return null;
  const [first] = errors;
  return new Error(`oxc could not parse ${file}: ${first.message}${first.line ? ` (line ${first.line})` : ''}`
    + `${errors.length > 1 ? ` and ${errors.length - 1} more error(s)` : ''}`);
}

/**
 * Sorted offsets of every line start, so an offset resolves by binary search instead of a scan of the file per node.
 * @param {string} text
 * @returns {(offset: number) => number}
 */
export function lineResolver(text) {
  const starts = [0];
  for (let i = 0; i < text.length; i += 1) if (text.charCodeAt(i) === 10) starts.push(i + 1);
  return (offset) => {
    let lo = 0;
    let hi = starts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (starts[mid] <= offset) lo = mid;
      else hi = mid - 1;
    }
    return lo + 1;
  };
}

/**
 * Load oxc's `parseSync` from whichever package in the repo has it installed.
 *
 * @param {string} repoRoot
 * @returns {(file: string, text: string) => ParsedModule} `file` names the grammar (`.ts`, `.tsx`, `.js`, `.jsx`, `.mts`…)
 *   and the file in a parse failure. The returned function THROWS when oxc recovered nothing ({@link parseFailure}); a
 *   partial parse returns its recovered `errors` for the caller to report.
 * @throws when no package has `oxc-parser` — a guard that cannot read source has not passed, so this is never a soft failure.
 */
export function loadParser(repoRoot) {
  const tried = [];
  const failures = [];
  for (const host of PARSER_HOSTS) {
    const manifest = join(repoRoot, ...host.split('/'), 'package.json');
    if (!existsSync(manifest)) continue;
    tried.push(host);
    try {
      const { parseSync } = createRequire(pathToFileURL(manifest))('oxc-parser');
      if (typeof parseSync !== 'function') {
        failures.push(`${host}: oxc-parser has no parseSync`);
        continue;
      }
      return (file, text) => {
        const result = parseSync(file, text);
        const lineOf = lineResolver(text);
        const errors = (result.errors ?? []).map((e) => {
          const start = e.labels?.[0]?.start;
          return { message: String(e.message), line: typeof start === 'number' ? lineOf(start) : 0 };
        });
        const failure = parseFailure(file, result, errors);
        if (failure) throw failure;
        return { program: result.program, comments: result.comments ?? [], text, lineOf, errors };
      };
    } catch (error) {
      failures.push(`${host}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  throw new Error(
    `could not load oxc-parser from any of ${tried.join(', ') || '(no candidate package found)'}` +
      `${failures.length ? ` (${failures.join('; ')})` : ''} — run \`pnpm install\` in one of them first.`,
  );
}

const SKIPPED_KEYS = new Set(['type', 'start', 'end', 'range', 'loc', 'parent']);

/**
 * Depth-first walk over every node of an ESTree tree.
 *
 * @param {any} root
 * @param {(node: any, ancestors: any[]) => (boolean | void)} visit `ancestors` runs root-first to the node's parent and is
 *   reused between calls — copy it to keep it. Return `false` to skip the node's children.
 */
export function walk(root, visit) {
  /** @type {any[]} */
  const ancestors = [];
  const step = (node) => {
    if (visit(node, ancestors) === false) return;
    ancestors.push(node);
    for (const key of Object.keys(node)) {
      if (SKIPPED_KEYS.has(key)) continue;
      const value = node[key];
      if (Array.isArray(value)) {
        for (const item of value) if (item && typeof item.type === 'string') step(item);
      } else if (value && typeof value === 'object' && typeof value.type === 'string') step(value);
    }
    ancestors.pop();
  };
  step(root);
}

/** The text of a string-like literal node (`'x'`, or a template with no substitutions), or null. */
export function stringValue(node) {
  if (!node) return null;
  if (node.type === 'Literal' && typeof node.value === 'string') return node.value;
  if (node.type === 'TemplateLiteral' && node.expressions.length === 0 && node.quasis.length === 1) {
    return node.quasis[0].value.cooked ?? node.quasis[0].value.raw;
  }
  return null;
}

/** The name an Identifier or string-Literal module-export name spells (`{ a as b }`, `{ 'a-b' as c }`). */
export function nameOf(node) {
  if (!node) return null;
  return node.type === 'Identifier' ? node.name : stringValue(node);
}

/** The statically-known module specifier of an `import(...)` / `require(...)` / import-type node, or null. */
function importTypeSource(node) {
  // oxc 0.161 spells it `source` (a plain Literal); earlier versions used `argument` / `parameter`,
  // either the literal itself or wrapped in a TSLiteralType.
  const argument = node.source ?? node.argument ?? node.parameter;
  return stringValue(argument?.type === 'TSLiteralType' ? argument.literal : argument);
}

/**
 * Every module reach the PARSER sees: static imports and re-exports, `import x = require()`, `import()` (expression
 * and type position) and `require()`. A specifier inside a string or template is not a node of any of these kinds.
 *
 * `names` is the list of names taken from the module, or null when the whole module is taken (a namespace import,
 * `export *`, a `require` / `import()` not destructured into names).
 *
 * @param {ParsedModule} parsed
 * @returns {{ specifier: string, offset: number, dynamic: boolean, typeOnly: boolean, names: string[] | null }[]}
 */
export function moduleReaches(parsed) {
  const found = [];
  const take = (specifier, node, dynamic, typeOnly, names) => {
    if (specifier !== null) found.push({ specifier, offset: node.start, dynamic, typeOnly, names });
  };

  walk(parsed.program, (node, ancestors) => {
    switch (node.type) {
      case 'ImportDeclaration': {
        let names = [];
        for (const spec of node.specifiers ?? []) {
          if (spec.type === 'ImportDefaultSpecifier') names.push('default');
          else if (spec.type === 'ImportNamespaceSpecifier') names = null;
          else if (names) names.push(nameOf(spec.imported));
          if (names === null) break;
        }
        take(stringValue(node.source), node.source, false, node.importKind === 'type', names);
        break;
      }
      case 'ExportAllDeclaration':
        take(stringValue(node.source), node.source, false, node.exportKind === 'type', null);
        break;
      case 'ExportNamedDeclaration':
        if (node.source) {
          take(stringValue(node.source), node.source, false, node.exportKind === 'type', (node.specifiers ?? []).map((s) => nameOf(s.local)));
        }
        break;
      case 'TSImportEqualsDeclaration':
        if (node.moduleReference?.type === 'TSExternalModuleReference') {
          take(stringValue(node.moduleReference.expression), node.moduleReference.expression, false, node.importKind === 'type', null);
        }
        break;
      case 'TSImportType':
        take(importTypeSource(node), node, true, true, null);
        break;
      case 'ImportExpression':
        take(stringValue(node.source), node.source, true, false, destructuredNames(ancestors));
        break;
      case 'CallExpression':
        if (node.callee?.type === 'Identifier' && node.callee.name === 'require' && node.arguments.length > 0) {
          take(stringValue(node.arguments[0]), node.arguments[0], true, false, destructuredNames(ancestors));
        }
        break;
      default:
    }
  });
  return found;
}

/**
 * The names `const { a, b } = await import('x')` / `= require('x')` takes from a module, or null when the module is not
 * destructured into names. `ancestors` is the walk's stack: its tail is the call's parent chain.
 */
function destructuredNames(ancestors) {
  let at = ancestors.length - 1;
  if (ancestors[at]?.type === 'AwaitExpression') at -= 1;
  const declarator = ancestors[at];
  if (declarator?.type !== 'VariableDeclarator' || declarator.id?.type !== 'ObjectPattern') return null;
  // `{ ...rest }` takes every export, so the module is taken whole.
  if (declarator.id.properties.some((p) => p.type !== 'Property')) return null;
  return declarator.id.properties.map((p) => nameOf(p.key)).filter((n) => n !== null);
}
