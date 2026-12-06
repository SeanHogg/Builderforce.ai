/**
 * extract.ts — one file's imports, read by oxc's parser (no TypeScript compiler API: the TS 7 native port has none).
 *
 * oxc's module record gives the static imports, the re-exports and the literal dynamic imports. CommonJS `require('…')`
 * and TypeScript's `import x = require('…')` are not module syntax, so they are read from the AST, and only when the
 * text mentions `require` at all.
 */

import { parseSync } from "oxc-parser";
import type { ImportRef } from "../importGraph.js";

export interface ExtractedImports {
  imports: ImportRef[];
  /** Syntax errors oxc recovered from; the imports it still found are kept. */
  parseErrors: number;
}

/** A string literal's value (`'x'`, `"x"` or a template without substitutions), else undefined. */
function literalText(text: string): string | undefined {
  const t = text.trim();
  const quote = t[0];
  if ((quote === "'" || quote === '"' || quote === "`") && t.length >= 2 && t[t.length - 1] === quote) {
    const body = t.slice(1, -1);
    return quote === "`" && body.includes("${") ? undefined : body;
  }
  return undefined;
}

type AstNode = { type?: string; [key: string]: unknown };

/** `require('x')` calls and `import x = require('x')` declarations, in source order. */
function commonJsImports(program: unknown, out: ImportRef[]): void {
  const stack: unknown[] = [program];
  while (stack.length > 0) {
    const node = stack.pop();
    if (Array.isArray(node)) { for (let i = node.length - 1; i >= 0; i--) stack.push(node[i]); continue; }
    if (!node || typeof node !== "object") continue;
    const n = node as AstNode;
    if (n.type === "CallExpression") {
      const callee = n.callee as AstNode | undefined;
      const args = n.arguments as AstNode[] | undefined;
      const arg = args?.[0];
      if (callee?.type === "Identifier" && callee.name === "require" && args?.length === 1 && arg?.type === "Literal" && typeof arg.value === "string") {
        out.push({ module: arg.value, typeOnly: false, dynamic: false });
      }
    } else if (n.type === "TSImportEqualsDeclaration") {
      const ref = n.moduleReference as AstNode | undefined;
      const expr = ref?.expression as AstNode | undefined;
      if (ref?.type === "TSExternalModuleReference" && typeof expr?.value === "string") {
        out.push({ module: expr.value, typeOnly: n.importKind === "type", dynamic: false });
      }
    }
    for (const key of Object.keys(n)) {
      if (key === "start" || key === "end" || key === "type") continue;
      const child = n[key];
      if (child && typeof child === "object") stack.push(child);
    }
  }
}

/** The imports of `file` (its name picks the dialect: `.ts`, `.tsx`, `.js`, …). */
export function extractImports(file: string, code: string): ExtractedImports {
  const parsed = parseSync(file, code);
  const imports: ImportRef[] = [];
  const m = parsed.module;
  for (const s of m.staticImports) {
    // A side-effect import (`import './x'`) has no bindings and always runs.
    const typeOnly = s.entries.length > 0 && s.entries.every((e) => e.isType);
    imports.push({ module: s.moduleRequest.value, typeOnly, dynamic: false });
  }
  // Re-exports: one per `export … from`, type-only when every exported name is.
  const reexports = new Map<string, boolean>();
  for (const s of m.staticExports) {
    for (const e of s.entries) {
      const from = e.moduleRequest?.value;
      if (from === undefined) continue;
      reexports.set(from, (reexports.get(from) ?? true) && e.isType);
    }
  }
  for (const [module, typeOnly] of reexports) imports.push({ module, typeOnly, dynamic: false });
  for (const d of m.dynamicImports) {
    const module = literalText(code.slice(d.moduleRequest.start, d.moduleRequest.end));
    if (module !== undefined) imports.push({ module, typeOnly: false, dynamic: true });
  }
  if (code.includes("require")) commonJsImports(parsed.program, imports);
  return { imports: mergeBySpecifier(imports), parseErrors: parsed.errors.length };
}

/**
 * One import per specifier, in first-seen order. oxc lists `export { x }` of an IMPORTED binding as an export with that
 * import's module request, and a file may import one module twice; either way it is one edge. It is type-only only when
 * every occurrence is, and dynamic only when every occurrence is (a static import of the same module loads it eagerly).
 */
function mergeBySpecifier(imports: readonly ImportRef[]): ImportRef[] {
  const merged = new Map<string, ImportRef>();
  for (const ref of imports) {
    const seen = merged.get(ref.module);
    merged.set(ref.module, seen ? { module: ref.module, typeOnly: seen.typeOnly && ref.typeOnly, dynamic: seen.dynamic && ref.dynamic } : { ...ref });
  }
  return [...merged.values()];
}
