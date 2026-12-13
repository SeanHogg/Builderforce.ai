/**
 * tokens.ts - the raw token stream every classifier in this directory indexes into, and the character-class predicates over one
 * token. The ONE home of the tokenizer and of the shared bracket-level types. Environment-neutral, pure.
 */

/** What a `{` opens (see bracketKinds.ts). */
export type BraceKind = "blk" | "obj" | "cls" | "decl" | "jsx";
/** The bracket directly around a token: a brace kind, `par` for `(` / `[`, `top` outside every bracket. */
export type Level = BraceKind | "par" | "top";

/** One token: a quoted run, a number, a word, or one operator / punctuation unit. */
const TOKEN = /"[^"\n]*"|'[^'\n]*'|`[^`]*`|\d[\w.]*|[A-Za-z_$#][\w$]*|=>|\.\.\.|[=!]==?|\?\?=?|\?\.|&&=?|\|\|=?|<=|>=|\+\+|--|[-+*/%&|^]=|\S/g;

/** The raw tokens of `masked` source text (what every classifier in this directory indexes into). */
export function rawTokens(masked: string): string[] {
  return masked.match(TOKEN) ?? [];
}

const WORD = /^[A-Za-z_$#]/;

/** Is `raw` a word token (an identifier or keyword), as opposed to a literal, number or punctuation? */
export function isWord(raw: string | undefined): boolean {
  return raw !== undefined && WORD.test(raw);
}

/** Is `raw` a quoted string / template run (`"` `'` `` ` ``) or a number token? */
export function isQuotedOrNumber(raw: string | undefined): boolean {
  if (raw === undefined || raw === "") return false;
  const c = raw.charCodeAt(0);
  return c === 34 || c === 39 || c === 96 || (c >= 48 && c <= 57);
}
