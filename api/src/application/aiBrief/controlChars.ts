/**
 * The ONE place the Daily AI Brief removes control characters from third-party text (feed titles, summaries, URLs).
 *
 * A NUL (`\u0000`) is not storable in a Postgres `text` column: ONE such character in ONE feed item makes the whole
 * multi-row insert fail, and since the item is fetched again on the next call, the day would fail the same way
 * forever. Every other C0 control character (except tab, newline and carriage return, which the text rules
 * keep) is junk in a headline. Both the fetchers' `oneLine` and the collect step go through this helper.
 */
// eslint-disable-next-line no-control-regex -- the control range IS the point of this helper
const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g;

export function stripControlChars(text: string): string;
export function stripControlChars(text: string | null | undefined): string | null | undefined;
export function stripControlChars(text: string | null | undefined): string | null | undefined {
  return typeof text === 'string' ? text.replace(CONTROL_CHARS, '') : text;
}
