/**
 * ONE comment stripper for the guards that read CODE, not the prose that explains it
 * (`api/scripts/lib/doAccept.mjs`, `frontend/scripts/check-collection-surfaces.mjs`).
 *
 * Every comment is BLANKED, never removed: each non-newline character becomes a space, so line numbers and offsets
 * into the result are the same as in the source.
 *  - A block comment goes whole, across lines.
 *  - A `//` comment opens only at line start or after whitespace, `;`, `{` or `}`, so `https://` inside a string is
 *    left alone, and a trailing comment after code is blanked too.
 *
 * Why one behaviour and no option: the frontend callers need the trailing-comment form (JSX and attributes are
 * followed by comments on the same line). The api callers (`doAccept`, `tableAdoption`, `check-api-contract-mirror`)
 * used narrower or removing forms; each produced identical guard output on this tree when moved onto this one.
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
