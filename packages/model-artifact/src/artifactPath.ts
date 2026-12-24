/**
 * The ONE artifact-path rule (docs/specs/own-model.md §2): a manifest file path that stays inside
 * its artifact folder. Every reader and writer of an artifact applies THIS check — the API before
 * a path becomes part of an R2 key, the machine store before it becomes a file under
 * `tenant/<artifactId>/`, the browser before it becomes a file in a picked folder — and the Rust
 * runtime mirrors it (`ArtifactFile::relative_path`). The cases every implementation must agree
 * on are `test-fixtures/manifest-golden.json`.
 *
 * Refused, never repaired (no trimming):
 *  - not a string, empty, or longer than {@link MAX_ARTIFACT_PATH_LENGTH};
 *  - a leading `/`, or an empty segment (`a//b`, a trailing `/`);
 *  - a `.` or `..` segment;
 *  - a backslash, or a `:` (a drive or an NTFS stream);
 *  - a control character (U+0000–U+001F, U+007F);
 *  - a blank segment: every character is whitespace ({@link isWhitespaceChar}).
 */

/** The longest path an artifact file may have (the API's R2-key bound). */
export const MAX_ARTIFACT_PATH_LENGTH = 512;

/**
 * Whitespace, spelled out (not `trim()`, whose set an engine may change): JavaScript's `\s`
 * — tab, LF, VT, FF, CR, space, U+00A0, U+1680, U+2000–U+200A, U+2028, U+2029, U+202F, U+205F,
 * U+3000, U+FEFF — plus U+0085 (NEL), which Rust's `char::is_whitespace` also counts.
 */
const WHITESPACE = /^[\t\n\v\f\r \u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]$/;

export function isWhitespaceChar(char: string): boolean {
  return WHITESPACE.test(char);
}

function isControlCode(code: number): boolean {
  return code <= 0x1f || code === 0x7f;
}

function isBlank(segment: string): boolean {
  for (const char of segment) if (!isWhitespaceChar(char)) return false;
  return true;
}

export function isSafeArtifactPath(path: unknown): path is string {
  if (typeof path !== 'string' || path.length === 0 || path.length > MAX_ARTIFACT_PATH_LENGTH) return false;
  if (path.startsWith('/') || path.includes('\\') || path.includes(':')) return false;
  for (let i = 0; i < path.length; i += 1) if (isControlCode(path.charCodeAt(i))) return false;
  return path.split('/').every((segment) => segment !== '' && segment !== '.' && segment !== '..' && !isBlank(segment));
}
