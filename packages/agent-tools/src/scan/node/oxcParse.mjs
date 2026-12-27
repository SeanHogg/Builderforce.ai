import { lineResolver, walk } from '../estree.mjs';
export { lineResolver, walk };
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

export { moduleReaches, stringValue, nameOf } from '../estree.mjs';
