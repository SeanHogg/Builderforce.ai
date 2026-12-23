/**
 * THE ACCOUNT UPLOAD PATHS — the one answer to "is this link one of the account's own uploaded files?", shared by a room's
 * pictures and models (`roomSafeUrl`, so a stranger's room cannot make a buyer's browser call the API) and the VS Code host's
 * attachment download (`clients/vscode/src/attachments/attachmentDownload.ts`, so the extension's credential only ever reads an
 * attachment).
 *
 * The link is judged AFTER it is resolved the way a browser or `fetch` resolves it (WHATWG URL: tabs and newlines deleted, `\`
 * read as `/`, `.` / `..` / `%2e` segments collapsed, in any case), never by pattern-matching the raw text — the raw text is what
 * a bypass hides in. Whitespace, control characters, `\` and an encoded `/` or `\` are refused before parsing.
 */

/** The account paths an uploaded file is read from: an upload (credentialed) and its signed copy. */
export const ACCOUNT_UPLOAD_PATH_PREFIXES = ['/api/brain/uploads/', '/api/brain-files/'] as const;

/** The origin a same-origin path is resolved against when there is no real one (a design read anywhere). */
const NO_ORIGIN = 'https://o.invalid';

/** Whitespace, a control character, a `\`, or an encoded `/` / `\` (which a server may decode into a separator after this check). */
// eslint-disable-next-line no-control-regex
const UNSAFE = /[\s\u0000-\u001f\u007f\\]|%2f|%5c/i;

/**
 * The normalised upload path (pathname + search + hash, relative to `base`'s own path) of `value`, or null when `value` is not
 * one of the account's uploaded files on `base`'s origin.
 *  - `value`: an absolute URL, or a same-origin path (`/api/brain/uploads/…`).
 *  - `base`: the account's origin, with any path the API is mounted under (`https://host/v1`). Absent ⇒ a same-origin path only.
 */
export function accountUploadPath(value: string, base: string = NO_ORIGIN): string | null {
  if (!value || UNSAFE.test(value)) return null;
  let parsed: URL;
  let root: URL;
  try {
    root = new URL(base);
    parsed = new URL(value, root);
  } catch {
    return null;
  }
  if (parsed.origin !== root.origin) return null;
  const mount = root.pathname.replace(/\/+$/, '');
  if (mount && !parsed.pathname.startsWith(`${mount}/`)) return null;
  const path = parsed.pathname.slice(mount.length);
  if (!ACCOUNT_UPLOAD_PATH_PREFIXES.some((prefix) => path.startsWith(prefix) && path.length > prefix.length)) return null;
  return `${path}${parsed.search}${parsed.hash}`;
}
