/**
 * What a LINE of a stored document can be, for `richText`.
 *
 * Each pattern reads its line once however long a run of spaces, dashes or hashes it holds: no two neighbouring
 * parts of a pattern may match the same character, or a line that fails in the end is tried at every split.
 */

export const FENCE = /^```([\w+-]*)\s*$/;
export const RULE = /^(?:-{3,}|\*{3,}|_{3,})$/;
export const QUOTE = /^>\s?(.*)$/;
export const BULLET = /^([ \t]*)[-*+]\s+(?!\s)(.*)$/;
export const ORDERED = /^([ \t]*)(\d+)[.)]\s+(?!\s)(.*)$/;
export const TABLE_RULE = /^[\s:|]*-[\s:|-]*$/;
export const COMMENT = /^<!--([\s\S]*?)-->$/;

const HEADING_OPEN = /^(#{1,6})\s+/;
/** What `.` does not match. A line holding one after its marker is not a heading. */
const LINE_TERMINATOR = /[\n\r\u2028\u2029]/;

/** A heading's level and text, without the closing hashes it may carry; `null` for any other line. */
export function readHeading(line: string): { level: number; text: string } | null {
  const open = HEADING_OPEN.exec(line);
  if (!open) return null;
  let end = line.length;
  while (end > open[0].length && line[end - 1] === '#') end -= 1;
  const text = line.slice(open[0].length, end).trimEnd();
  return LINE_TERMINATOR.test(text) ? null : { level: open[1]!.length, text };
}
