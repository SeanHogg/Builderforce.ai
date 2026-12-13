/**
 * normalize.ts - a JS/TS unit's text as a normalized token stream, so a renamed copy has the same stream.
 *
 * The input is MASKED source (`maskSource(...).bare`: comments blanked, string contents blanked). Every identifier that is
 * not a keyword and not a member name or object-literal key becomes a positional placeholder (`$0`, `$1`, ... in order of
 * first appearance within the unit), numbers become `NUM`, strings `STR`; keywords, members, keys, operators, punctuation
 * and call shape are kept. Pure.
 */

const KEYWORDS: ReadonlySet<string> = new Set([
  "abstract", "as", "async", "await", "break", "case", "catch", "class", "const", "continue", "debugger", "declare",
  "default", "delete", "do", "else", "enum", "export", "extends", "finally", "for", "from", "function", "get", "if",
  "implements", "import", "in", "instanceof", "interface", "keyof", "let", "new", "of", "private", "protected", "public",
  "readonly", "return", "satisfies", "set", "static", "super", "switch", "this", "throw", "try", "type", "typeof", "var",
  "void", "while", "with", "yield", "null", "undefined", "true", "false",
  "string", "number", "boolean", "any", "unknown", "never", "object", "symbol", "bigint",
]);

/** One token: a quoted run, a number, a word, or one operator / punctuation unit. */
const TOKEN = /"[^"\n]*"|'[^'\n]*'|`[^`]*`|\d[\w.]*|[A-Za-z_$#][\w$]*|=>|\.\.\.|[=!]==?|\?\?=?|\?\.|&&=?|\|\|=?|<=|>=|\+\+|--|[-+*/%&|^]=|\S/g;

/** A positional placeholder (`$0`, `$1`, ...). */
const PLACEHOLDER = /^\$\d/;

/**
 * The same stream with every identifier placeholder collapsed to `ID`: the near detector shingles THIS, so inserting a
 * parameter or a local early in a copy shifts no placeholder numbering and changes only the shingles around the insert.
 */
export function identifierClassTokens(tokens: readonly string[]): string[] {
  return tokens.map((t) => (PLACEHOLDER.test(t) ? "ID" : t));
}

const WORD = /^[A-Za-z_$#]/;

/**
 * Which tokens are a LITERAL word rather than a free identifier: a member name after `.` / `?.`, and an object-literal key or
 * class-field name (a word before `:` directly inside `{`, after `{`, `,` or `;`, found with a stack of the open brackets). `flags[i]` is true for such a token; only
 * word tokens are ever flagged. The ONE classification {@link nearTokens} and {@link normalizeTokens} both apply, so a member or
 * key keeps its own name in both streams and a local that happens to share its name is still just a local.
 */
function literalWordFlags(raws: readonly string[]): boolean[] {
  const open: string[] = [];
  return raws.map((raw, i) => {
    if (WORD.test(raw)) {
      const prev = raws[i - 1];
      const member = prev === "." || prev === "?.";
      // `;` starts the next class member (`class A { foo: number; bar: string }`), exactly as `{` starts the first one, so
      // every field name is a member name, not just the first. A shorthand `{ x }` has no `:` and so is a local binding.
      const key = (prev === "{" || prev === "," || prev === ";") && raws[i + 1] === ":" && open[open.length - 1] === "{";
      return member || key;
    }
    if (raw === "(" || raw === "[" || raw === "{") open.push(raw);
    else if (raw === ")" || raw === "]" || raw === "}") open.pop();
    return false;
  });
}

/**
 * The NEAR token stream of `masked` source text: what the near detector shingles. Free identifiers collapse to `ID` (a renamed
 * copy and a copy with an early inserted parameter keep their shingles), but a member name after `.` / `?.` and an
 * object-literal key (a word before `:` directly inside `{`) stay LITERAL, so two tables or option objects that merely share a
 * shape are not near. Same tokenizer as {@link normalizeTokens}, so the two streams have the same length.
 */
export function nearTokens(masked: string): string[] {
  const raws = masked.match(TOKEN) ?? [];
  const literal = literalWordFlags(raws);
  return raws.map((raw, i) => {
    const c = raw.charCodeAt(0);
    if (c === 34 || c === 39 || c === 96) return "STR";
    if (c >= 48 && c <= 57) return "NUM";
    if (KEYWORDS.has(raw)) return raw;
    if (WORD.test(raw)) return literal[i] ? raw : "ID";
    return raw;
  });
}

/** The distinct identifier names of `masked` source text (every non-keyword word: free names, members and keys), sorted. */
export function identifierNames(masked: string): string[] {
  const names = new Set<string>();
  for (const raw of masked.match(TOKEN) ?? []) if (WORD.test(raw) && !KEYWORDS.has(raw)) names.add(raw);
  return [...names].sort();
}

/**
 * The normalized tokens of `masked` source text. Only FREE identifiers get a positional placeholder; a member name and an
 * object-literal key stay literal (see {@link literalWordFlags}), so a local that shares its name with a property never
 * collapses onto the same placeholder as that property in a renamed copy.
 */
export function normalizeTokens(masked: string): string[] {
  const raws = masked.match(TOKEN) ?? [];
  const literal = literalWordFlags(raws);
  const placeholders = new Map<string, string>();
  return raws.map((raw, i) => {
    const c = raw.charCodeAt(0);
    if (c === 34 || c === 39 || c === 96) return "STR"; // " ' `
    if (c >= 48 && c <= 57) return "NUM";
    if (KEYWORDS.has(raw)) return raw;
    if (WORD.test(raw)) {
      if (literal[i]) return raw;
      let p = placeholders.get(raw);
      if (p === undefined) { p = `$${placeholders.size}`; placeholders.set(raw, p); }
      return p;
    }
    return raw;
  });
}
