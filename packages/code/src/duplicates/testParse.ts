/**
 * testParse.ts - the native oxc binding the detector's tests share, and the snippet helpers the token-level tests use. Tests
 * only (the hosts bind their own `ParseProgram`: native in Node, wasm in a Worker).
 *
 * A token-level test feeds a SNIPPET (`const t = { k: w.x };`, `f(a: number)`, `{ a: o.var }`), which is rarely a whole valid
 * program. {@link snippetRoles} parses it as written, else wrapped as a function body, an expression or a class body, and keeps
 * the first reading the parser accepts with no error; the roles then come from a real AST, as in production.
 */

import { parseSync } from "oxc-parser";
import { identifierRoles, type IdentifierRoles, type ParseProgram } from "./identifierRoles.js";
import { nearTokens, normalizeTokens } from "./normalize.js";

export const nativeParse: ParseProgram = (path, source) => parseSync(path, source);

/** `[before, after]` text that makes a snippet a whole program: as written, a function / generator / async body, an expression, a class body. */
const WRAPS: ReadonlyArray<readonly [string, string]> = [
  ["", ""], ["function __w(){\n", "\n}"], ["function* __g(){\n", "\n}"], ["async function __a(){\n", "\n}"], ["(", ")"], ["class __C{\n", "\n}"],
];

/** The roles of a whole file (`path` picks the language), read from its AST. */
export function sourceRoles(path: string, source: string): IdentifierRoles {
  return identifierRoles(parseSync(path, source), source);
}

export interface SnippetRoles {
  roles: IdentifierRoles;
  /** Where the snippet starts inside the parsed text (the wrapper's length). */
  base: number;
}

/**
 * The roles of `snippet` read from its AST (`.tsx`, so JSX parses). THROWS when no reading parses cleanly: a test that
 * deliberately uses broken code calls the parser directly.
 */
export function snippetRoles(snippet: string): SnippetRoles {
  for (const [before, after] of WRAPS) {
    const text = before + snippet + after;
    const result = parseSync("snippet.tsx", text);
    if (result.errors.length === 0) return { roles: identifierRoles(result, text), base: before.length };
  }
  throw new Error(`snippet does not parse as a program, a function / generator / async body, an expression or a class body: ${snippet}`);
}

/** `normalizeTokens` of a snippet, its roles read from its own AST. */
export function normalizeSnippet(snippet: string): string[] {
  const { roles, base } = snippetRoles(snippet);
  return normalizeTokens(snippet, roles, base);
}

/** `nearTokens` of a snippet, its roles read from its own AST. */
export function nearSnippet(snippet: string): string[] {
  const { roles, base } = snippetRoles(snippet);
  return nearTokens(snippet, roles, base);
}
