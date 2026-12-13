/**
 * units.ts - the definitions of a JS/TS file that can be duplicated, each with its masked text: functions, methods,
 * classes, components and arrow constants. The definitions are `extractSymbols`' and their spans are `ownerSpans`' (the
 * same two the symbol relations read); the text is `maskSource(...).bare` through `maskLines`. Nothing here parses source
 * a second way. Pure.
 */

import { maskLines } from "../parse/callScan.js";
import { ownerSpans } from "../parse/ownerSpans.js";
import { extractSymbols, symbolLanguageOf } from "../parse/symbols.js";
import { importsOf } from "../parse/symbolImports.js";
import type { CodeSymbol } from "../parse/symbolTypes.js";
import type { UnitKind } from "./types.js";

export interface UnitSpan {
  name: string;
  kind: UnitKind;
  exported: boolean;
  /** 1-based, inclusive. */
  startLine: number;
  endLine: number;
  /** The unit's source with comments and string contents blanked (what the arity and the identifier bag read). */
  masked: string;
  /** The unit's RAW source (whole lines): what the AST-driven normalizer tokenizes. */
  text: string;
  /** The absolute offset of `text` in the file: the offsets the identifier roles are keyed by. */
  offset: number;
  /** The file imports this unit's name (a wrapper or decorator over the imported one). */
  importsOwnName: boolean;
}

/** More definitions than this in one file is generated or data code, not worth fingerprinting whole. */
const MAX_UNIT_SYMBOLS = 5000;

/**
 * What follows `=` in a function-valued constant: a `function` expression, `x =>`, or a parameter list followed by `=>`
 * (optionally generic and with a return type). A call that merely takes a callback (`z.object(...)`, `styled(...)`,
 * `defineConfig(x => ...)`) is NOT a function value.
 */
const FUNCTION_VALUE = /^\s*(?:async\s+)?(?:function\b|[A-Za-z_$][\w$]*\s*=>|(?:<[^>()]*>\s*)?\((?:[^()]|\([^()]*\))*\)\s*(?::\s*[^=;{]+?)?\s*=>)/;

/** Generated or bundled code: a declaration file, or a line no human wrote (minified). */
const DECLARATION_FILE = /\.d\.[cm]?ts$/;
const MINIFIED_LINE_LENGTH = 500;
const MINIFIED = new RegExp(`[^\\n]{${MINIFIED_LINE_LENGTH + 1}}`);

/** True for a `.d.ts` file or minified source: neither holds implementations worth comparing. */
export function isGeneratedSource(path: string, source: string): boolean {
  return DECLARATION_FILE.test(path) || MINIFIED.test(source);
}

function unitKind(symbol: CodeSymbol, text: string): UnitKind | undefined {
  const component = /^[A-Z]/.test(symbol.name);
  switch (symbol.kind) {
    case "class": return "class";
    case "method": return "method";
    case "function": return component ? "component" : "function";
    case "const": {
      const eq = text.search(/=(?!>)/); // the declaration's `=`, not the arrow of a function type annotation
      if (eq < 0 || !FUNCTION_VALUE.test(text.slice(eq + 1))) return undefined;
      return component ? "component" : "arrow";
    }
    default: return undefined;
  }
}

/** The 1-based inclusive end line of each symbol (by index): a top-level span's, or the last line a method owns. */
function endLines(symbols: readonly CodeSymbol[], lineCount: number, masked: readonly string[]): Map<number, number> {
  const { owner, spanEnd } = ownerSpans(masked, symbols);
  const ends = new Map<number, number>(spanEnd);
  for (let l = 0; l < lineCount; l += 1) {
    const o = owner[l]!;
    if (o >= 0 && symbols[o]!.container && (ends.get(o) ?? 0) < l + 1) ends.set(o, l + 1);
  }
  return ends;
}

/** The offset each line of `source` starts at (lines end at `\n`, as `maskLines` splits them). */
function lineStarts(source: string): number[] {
  const starts = [0];
  for (let i = source.indexOf("\n"); i >= 0; i = source.indexOf("\n", i + 1)) starts.push(i + 1);
  return starts;
}

/** The duplicable definitions of `source`, in line order. Empty for any language but JS/TS, and for generated code. */
export function extractUnits(path: string, source: string): UnitSpan[] {
  if (symbolLanguageOf(path) !== "js" || isGeneratedSource(path, source)) return [];
  const symbols = extractSymbols(path, source, MAX_UNIT_SYMBOLS);
  if (symbols.length === 0) return [];
  const masked = maskLines(source);
  const ends = endLines(symbols, masked.length, masked);
  // Every name the file imports, by its local name AND by the name it has in the module it comes from.
  const imported = new Set<string>();
  for (const [local, imp] of importsOf(source.split(/\r?\n/), masked)) { imported.add(local); imported.add(imp.name); }
  const starts = lineStarts(source);
  const out: UnitSpan[] = [];
  symbols.forEach((symbol, i) => {
    const endLine = ends.get(i);
    if (symbol.callback || endLine === undefined || endLine < symbol.line) return; // a route handler or listener is no unit
    const text = masked.slice(symbol.line - 1, endLine).join("\n");
    const kind = unitKind(symbol, text);
    if (!kind) return;
    const offset = starts[symbol.line - 1] ?? 0;
    const end = endLine < starts.length ? starts[endLine]! - 1 : source.length;
    out.push({
      name: symbol.name, kind, exported: symbol.exported && !symbol.container, startLine: symbol.line, endLine, masked: text,
      text: source.slice(offset, end), offset, importsOwnName: imported.has(symbol.name),
    });
  });
  return out;
}
