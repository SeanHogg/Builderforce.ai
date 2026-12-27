/**
 * ONE comment stripper for the guards that read CODE, not the prose that explains it.
 *
 * Every comment is BLANKED, never removed: each non-newline character becomes a space, so line numbers and offsets
 * into the result are the same as in the source.
 *  - A block comment goes whole, across lines.
 *  - A `//` comment opens only at line start or after whitespace, `;`, `{` or `}`, so `https://` inside a string is
 *    left alone, and a trailing comment after code is blanked too.
 *
 * Why one behaviour and no option: callers need the trailing-comment form (JSX and attributes are followed by comments
 * on the same line), and every narrower or removing copy that was moved onto this one produced identical guard output.
 *
 * The one documented string-aware exception is `api/scripts/lib/ddlFromDrizzle.mjs`, which must not blank a `//` or a
 * block-comment opener inside a string literal and so keeps its own string-aware stripper.
 *
 * Guarantee, and its limit: this does NOT parse string literals. A string containing ` //` (a space, `;`, `{` or `}`
 * then two slashes) has the rest of its line blanked, and a string containing a block-comment opener blanks up to the
 * next closer. The callers are guards over source where that is acceptable, and `doAccept` was verified by grep that
 * no `.accept()` in `api/src` shares a line with such a string.
 *
 * @param {string} text
 * @returns {string}
 */
export function stripComments(text) {
  const noBlocks = text.replace(/\/\*[\s\S]*?\*\//g, (block) => block.replace(/[^\n]/g, ' '));
  return noBlocks.replace(/(^|[\s;{}])\/\/[^\n]*/g, (match, lead) => lead + ' '.repeat(match.length - lead.length));
}
