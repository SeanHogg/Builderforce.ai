/**
 * normalize.ts - a JS/TS unit's text as a normalized token stream, so a renamed copy has the same stream.
 *
 * The input is the unit's RAW source plus the file's {@link IdentifierRoles} (identifierRoles.ts: what the parser's AST says
 * each identifier is, never a guess from the surrounding tokens). A `binding` identifier (a local, a parameter, a declaration
 * name, a class-body member, a reference to any of them) becomes a positional placeholder (`$0`, `$1`, ... in order of first
 * appearance within the unit); a `literal` identifier (a member name, a key, a JSX name, a label, a `case` constant) is kept;
 * a word the AST does not name is kept too (a keyword, JSX text). Numbers become `NUM`, strings and template quasis `STR`;
 * operators, punctuation and call shape are kept. A kept word spelled like a placeholder (`.$0`) is escaped, so it can never
 * equal one. Pure.
 */
import type { IdentifierRoles } from "./identifierRoles.js";
import { isQuotedOrNumber, isWord, rawTokens, tokenSpans } from "./tokens.js";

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
/** A word spelled exactly like a placeholder. */
const LOOKS_LIKE_PLACEHOLDER = /^\$\d+$/;

/** A kept word as it enters a stream: escaped when it would read as a placeholder. */
export const keptWord = (raw: string): string => (LOOKS_LIKE_PLACEHOLDER.test(raw) ? `\\${raw}` : raw);

/**
 * The same stream with every identifier placeholder collapsed to `ID`: the near detector shingles THIS, so inserting a
 * parameter or a local early in a copy shifts no placeholder numbering and changes only the shingles around the insert.
 */
export function identifierClassTokens(tokens: readonly string[]): string[] {
  return tokens.map((t) => (PLACEHOLDER.test(t) ? "ID" : t));
}

export interface TokenStreams {
  /** The exact-match stream: positional placeholders. */
  normalized: string[];
  /** The near stream: placeholders collapse to `ID`, kept names stay (two tables of different things are not alike). */
  near: string[];
  body: string[];
  bodyTokens: number;
}

/**
 * Both streams of one unit: `text` is its raw source and `base` the absolute offset it starts at in the parsed file (the
 * offsets `roles` are keyed by). The two streams have the same length and are classified ONCE, so they always agree.
 */
export function tokenStreams(text: string, roles: IdentifierRoles, base = 0, bodyStart = base): TokenStreams {
  const placeholders = new Map<string, string>();
  const normalized: string[] = [];
  const near: string[] = [];
  const body: string[] = [];
  const spans = tokenSpans(text, base, roles.masked, roles.comments);
  for (const { text: raw, start } of spans) {
    const value = valueToken(raw);
    if (value !== undefined) { normalized.push(value); near.push(value); continue; }
    if (!isWord(raw)) { normalized.push(raw); near.push(raw); continue; }
    if (roles.binding.has(start)) {
      let p = placeholders.get(raw);
      if (p === undefined) { p = `$${placeholders.size}`; placeholders.set(raw, p); }
      normalized.push(p);
      near.push("ID");
      continue;
    }
    // A literal name, a keyword, or a word the AST does not name: kept as written (no role is never a placeholder).
    const kept = keptWord(raw);
    normalized.push(kept);
    near.push(kept);
  }
  let bodyTokens = 0;
  for (const [i, token] of spans.entries()) {
    if (token.start < bodyStart) continue;
    bodyTokens++;
    if (near[i] === "STR") {
      const end = roles.literalEnds?.get(token.start);
      const literal = end === undefined ? "" : text.slice(token.start - base, end - base);
      // SQL and generated workflows can contain the entire operation inside a template.
      for (const word of literal.match(/[\p{L}\d_]+/gu) ?? ["STR"]) body.push("literal:" + word);
    } else {
      body.push(near[i] === "ID" ? roles.imports?.get(token.text) ?? "ID" : near[i]!);
    }
  }
  return { normalized, near, body, bodyTokens };
}

/** The exact-match tokens of `text` (see {@link tokenStreams}). */
export const normalizeTokens = (text: string, roles: IdentifierRoles, base = 0): string[] => tokenStreams(text, roles, base).normalized;

/** The NEAR tokens of `text` (see {@link tokenStreams}): what the near detector shingles. */
export const nearTokens = (text: string, roles: IdentifierRoles, base = 0): string[] => tokenStreams(text, roles, base).near;

/** The distinct identifier names of `masked` source text (every non-keyword word: free names, members and keys), sorted. */
export function identifierNames(masked: string): string[] {
  const names = new Set<string>();
  for (const raw of rawTokens(masked)) if (isWord(raw) && !KEYWORDS.has(raw)) names.add(raw);
  return [...names].sort();
}
