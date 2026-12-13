/**
 * tokens.ts - the ONE tokenizer of the duplicate detector, and the character-class predicates over one token. Two modes:
 *
 *   - {@link rawTokens}: a MASKED source string (comments and string contents already blanked), quoted runs one token.
 *   - {@link tokenSpans}: the unit's RAW source plus the AST's mask ranges (strings, template quasis, comments), every token
 *     carrying its absolute offset so the identifier roles (identifierRoles.ts) can be looked up by it.
 *
 * Environment-neutral, pure.
 */

/** One token and the absolute source offset it starts at. */
export interface Token {
  text: string;
  start: number;
}

/** A half-open `[start, end)` source range. */
export type OffsetRange = readonly [start: number, end: number];

/** A number, a word (Unicode identifier start / continue), an operator unit, or any other single character. */
const CORE = "\\d[\\w.]*|[\\p{ID_Start}_$#][\\p{ID_Continue}$\\u200c\\u200d]*|=>|\\.\\.\\.|[=!]==?|\\?\\?=?|\\?\\.|&&=?|\\|\\|=?|<=|>=|\\+\\+|--|[-+*/%&|^]=|\\S";
/** A quoted run: only meaningful when the source was MASKED first (a quote inside raw JSX text is not a string). */
const QUOTED = "\"[^\"\\n]*\"|'[^'\\n]*'|`[^`]*`";

/** The raw tokens of `masked` source text: a quoted run is ONE token. */
export function rawTokens(masked: string): string[] {
  return masked.match(new RegExp(`${QUOTED}|${CORE}`, "gu")) ?? [];
}

/** A masked range inside a unit: `emit` is a string / quasi (one `""` token), otherwise a comment (no token). */
interface Mask {
  start: number;
  end: number;
  emit: boolean;
}

/** The index of the first range that ends after `from` (ranges are sorted and disjoint). */
function firstEndingAfter(ranges: readonly OffsetRange[], from: number): number {
  let lo = 0;
  let hi = ranges.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (ranges[mid]![1] <= from) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

function masksWithin(strings: readonly OffsetRange[], comments: readonly OffsetRange[], from: number, to: number): Mask[] {
  const out: Mask[] = [];
  const take = (ranges: readonly OffsetRange[], emit: boolean): void => {
    for (let i = firstEndingAfter(ranges, from); i < ranges.length && ranges[i]![0] < to; i += 1) {
      out.push({ start: ranges[i]![0], end: ranges[i]![1], emit });
    }
  };
  take(strings, true);
  take(comments, false);
  return out.sort((a, b) => a.start - b.start);
}

/**
 * The tokens of `text`, a unit's RAW source that starts at absolute offset `base`. A string / template-quasi range becomes
 * the one token `""` (a quoted run); a comment range yields no token. Everything between ranges (including every template
 * EXPRESSION) is tokenized normally. `strings` and `comments` are sorted, disjoint, absolute.
 */
export function tokenSpans(text: string, base: number, strings: readonly OffsetRange[], comments: readonly OffsetRange[]): Token[] {
  const masks = masksWithin(strings, comments, base, base + text.length);
  const word = new RegExp(CORE, "gu");
  const out: Token[] = [];
  let pos = 0;
  let k = 0;
  while (pos < text.length) {
    while (k < masks.length && masks[k]!.end - base <= pos) k += 1;
    word.lastIndex = pos;
    const found = word.exec(text);
    const mask = masks[k];
    if (mask !== undefined && mask.start - base <= (found?.index ?? text.length)) {
      if (mask.emit) out.push({ text: '""', start: mask.start });
      pos = mask.end - base;
      k += 1;
      continue;
    }
    if (found === null) break;
    out.push({ text: found[0], start: base + found.index });
    pos = found.index + found[0].length;
  }
  return out;
}

const WORD = /^[\p{ID_Start}_$#]/u;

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
