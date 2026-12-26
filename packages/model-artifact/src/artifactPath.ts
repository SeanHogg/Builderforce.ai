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
 *  - a lone UTF-16 surrogate ({@link hasLoneSurrogate});
 *  - a blank segment: every character is whitespace ({@link isWhitespaceChar}).
 */

/** The longest path an artifact file may have (the API's R2-key bound). */
const MAX_ARTIFACT_PATH_LENGTH = 512;

/**
 * Whitespace, spelled out (not `trim()`, whose set an engine may change): JavaScript's `\s`
 * — tab, LF, VT, FF, CR, space, U+00A0, U+1680, U+2000–U+200A, U+2028, U+2029, U+202F, U+205F,
 * U+3000, U+FEFF — plus U+0085 (NEL), which Rust's `char::is_whitespace` also counts.
 */
const WHITESPACE = /^[\t\n\v\f\r \u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]$/;

function isWhitespaceChar(char: string): boolean {
  return WHITESPACE.test(char);
}

function isControlCode(code: number): boolean {
  return code <= 0x1f || code === 0x7f;
}

/**
 * Whether `text` holds an unpaired UTF-16 surrogate — a string no file system, R2 key or Rust
 * `String` can carry, so the path is refused rather than mangled to U+FFFD. The ONE check: a
 * tenant manifest reader holds every string and key of the manifest to it too (bfi's serde_json
 * refuses a lone surrogate escape anywhere in the text).
 */
export function hasLoneSurrogate(text: string): boolean {
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = text.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        i += 1;
        continue;
      }
      return true;
    }
    if (code >= 0xdc00 && code <= 0xdfff) return true;
  }
  return false;
}

function isBlank(segment: string): boolean {
  for (const char of segment) if (!isWhitespaceChar(char)) return false;
  return true;
}

/** `segment` without the trailing dots and spaces Windows drops from a file name. */
const withoutTrailingDotsAndSpaces = (segment: string): string => segment.replace(/[. ]+$/, '');

/**
 * The name a filesystem that ignores case and Unicode form, and drops trailing dots and spaces
 * (Windows, macOS), may give `path`: a comparison key, never a path to store. In this order, which
 * bfi's `folded_path` repeats:
 *  - NFC, so one letter spelled two ways (`è` / `e` + U+0300) is one;
 *  - lower, upper, lower case, so characters that differ only in one direction (`ſ`/`s`, `ς`/`σ`) fold
 *    together too; lower first, because upper case leaves `ẞ` alone but makes `ß` `SS`;
 *  - NFC again, because a case mapping can leave a letter in pieces (`ΐ`) that its other case does not.
 *
 * The case and normalization data are the host's: bfi and every JS engine agree on the characters
 * their Unicode versions share, and can differ on one whose data is newer than a host's tables.
 */
export const foldedArtifactPath = (path: string): string =>
  path.split('/').map(withoutTrailingDotsAndSpaces).join('/').normalize('NFC').toLowerCase().toUpperCase().toLowerCase().normalize('NFC');

export const TENANT_MANIFEST_SIDECAR = 'manifest.json';

export function isSafeArtifactPath(path: unknown): path is string {
  if (typeof path !== 'string' || path.length === 0 || path.length > MAX_ARTIFACT_PATH_LENGTH) return false;
  if (path.startsWith('/') || path.includes('\\') || path.includes(':')) return false;
  for (let i = 0; i < path.length; i += 1) if (isControlCode(path.charCodeAt(i))) return false;
  if (hasLoneSurrogate(path)) return false;
  // The root completion marker cannot also be a payload file or a payload directory.
  const root = withoutTrailingDotsAndSpaces(path.split('/', 1)[0]!).toLowerCase();
  if (root === TENANT_MANIFEST_SIDECAR) return false;
  return path.split('/').every((segment) => segment !== '' && segment !== '.' && segment !== '..' && !isBlank(segment));
}
