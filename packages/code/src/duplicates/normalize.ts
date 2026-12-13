/**
 * normalize.ts - a JS/TS unit's text as a normalized token stream, so a renamed copy has the same stream.
 *
 * The input is MASKED source (`maskSource(...).bare`: comments blanked, string contents blanked). Every identifier that is
 * not a keyword and not a member name or object-literal key becomes a positional placeholder (`$0`, `$1`, ... in order of
 * first appearance within the unit), numbers become `NUM`, strings `STR`; keywords, members, keys, operators, punctuation
 * and call shape are kept. Pure.
 */
import { bracketKinds } from "./bracketKinds.js";
import { scanJsx } from "./jsxScan.js";
import {
  declaratorListFlags, isCaseConstant, isKey, isLabel, isMemberAccess, isMemberDefinition, labelNames,
} from "./memberRules.js";
import { isQuotedOrNumber, isWord, rawTokens } from "./tokens.js";

const KEYWORDS: ReadonlySet<string> = new Set([
  "abstract", "as", "async", "await", "break", "case", "catch", "class", "const", "continue", "debugger", "declare",
  "default", "delete", "do", "else", "enum", "export", "extends", "finally", "for", "from", "function", "get", "if",
  "implements", "import", "in", "instanceof", "interface", "keyof", "let", "new", "of", "private", "protected", "public",
  "readonly", "return", "satisfies", "set", "static", "super", "switch", "this", "throw", "try", "type", "typeof", "var",
  "void", "while", "with", "yield", "null", "undefined", "true", "false",
  "string", "number", "boolean", "any", "unknown", "never", "object", "symbol", "bigint",
]);

/** `STR` for a quoted run, `NUM` for a number, undefined for any other token. */
function valueToken(raw: string): "STR" | "NUM" | undefined {
  if (!isQuotedOrNumber(raw)) return undefined;
  return raw.charCodeAt(0) >= 48 && raw.charCodeAt(0) <= 57 ? "NUM" : "STR";
}

/** A positional placeholder (`$0`, `$1`, ...). */
const PLACEHOLDER = /^\$\d/;

/**
 * The same stream with every identifier placeholder collapsed to `ID`: the near detector shingles THIS, so inserting a
 * parameter or a local early in a copy shifts no placeholder numbering and changes only the shingles around the insert.
 */
export function identifierClassTokens(tokens: readonly string[]): string[] {
  return tokens.map((t) => (PLACEHOLDER.test(t) ? "ID" : t));
}

/**
 * Which tokens are a LITERAL word rather than a free identifier: member access, object / destructuring keys and shorthand,
 * interface / type-literal / enum member names, JSX markup, labels and `case` constants. Locals, parameters and declaration
 * names (functions and class-body members) are NOT literal. `flags[i]` is true for such a token; only word tokens are ever
 * flagged. The ONE classification {@link nearTokens} and {@link normalizeTokens} both apply, so the two streams agree. The
 * rules live in memberRules.ts, the bracket classification in bracketKinds.ts, the markup in jsxScan.ts.
 */
function literalWordFlags(raws: readonly string[]): boolean[] {
  const jsx = scanJsx(raws);
  const { within } = bracketKinds(raws, jsx.container);
  const inDeclList = declaratorListFlags(raws);
  const labels = labelNames(raws);
  return raws.map((raw, i) =>
    isWord(raw) && (
      jsx.literal[i] === true || isMemberAccess(raws, i) || isLabel(raws, i, labels) || isCaseConstant(raws, i) ||
      isKey(raws, i, within[i]!, inDeclList[i] === true) || isMemberDefinition(raws, i, within[i]!)
    ),
  );
}

/**
 * The NEAR token stream of `masked` source text: what the near detector shingles. Free identifiers collapse to `ID` (a renamed
 * copy and a copy with an early inserted parameter keep their shingles), but a member name after `.` / `?.` and an
 * object-literal key (a word before `:` directly inside `{`) stay LITERAL, so two tables or option objects that merely share a
 * shape are not near. Same tokenizer as {@link normalizeTokens}, so the two streams have the same length.
 */
export function nearTokens(masked: string): string[] {
  const raws = rawTokens(masked);
  const literal = literalWordFlags(raws);
  return raws.map((raw, i) => {
    const value = valueToken(raw);
    if (value !== undefined) return value;
    if (KEYWORDS.has(raw)) return raw;
    if (isWord(raw)) return literal[i] ? raw : "ID";
    return raw;
  });
}

/** The distinct identifier names of `masked` source text (every non-keyword word: free names, members and keys), sorted. */
export function identifierNames(masked: string): string[] {
  const names = new Set<string>();
  for (const raw of rawTokens(masked)) if (isWord(raw) && !KEYWORDS.has(raw)) names.add(raw);
  return [...names].sort();
}

/**
 * The normalized tokens of `masked` source text. Only FREE identifiers get a positional placeholder; a member name and an
 * object-literal key stay literal (see {@link literalWordFlags}), so a local that shares its name with a property never
 * collapses onto the same placeholder as that property in a renamed copy.
 */
export function normalizeTokens(masked: string): string[] {
  const raws = rawTokens(masked);
  const literal = literalWordFlags(raws);
  const placeholders = new Map<string, string>();
  return raws.map((raw, i) => {
    const value = valueToken(raw);
    if (value !== undefined) return value;
    if (KEYWORDS.has(raw)) return raw;
    if (isWord(raw)) {
      if (literal[i]) return raw;
      let p = placeholders.get(raw);
      if (p === undefined) { p = `$${placeholders.size}`; placeholders.set(raw, p); }
      return p;
    }
    return raw;
  });
}
