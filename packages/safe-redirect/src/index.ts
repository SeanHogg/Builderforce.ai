/**
 * Same-origin redirect guard (open-redirect fix — M5), written ONCE for both
 * sides of the package boundary: the API validates the value before reflecting
 * it into a redirect, and the web client validates it before navigating. Either
 * side alone is bypassable, so both must hold the SAME rule — this one.
 *
 * A post-login redirect target is only safe when it is a RELATIVE path that
 * stays on THIS origin. This rejects:
 *   - absolute URLs            → `https://evil.com`
 *   - protocol-relative URLs   → `//evil.com` (the browser treats these as
 *                                 cross-origin)
 *   - scheme URLs              → `javascript:…`, `data:…`, `http://…`, and a
 *                                 `://` in the PATH (`/https://evil.com`); a
 *                                 URL in the query or hash is fine
 *   - backslash tricks         → `/\evil.com`, `\\evil.com` (browsers normalise
 *                                 `\` to `/`, so `/\evil.com` navigates off-site)
 *   - control characters       → `/\t/evil.com`, `/\n/evil.com` (the URL parser
 *                                 DELETES tab and newline anywhere in its input,
 *                                 so these become `//evil.com` once navigated)
 * Anything unsafe falls back to `/dashboard`.
 */

/** C0 controls and DEL. No legitimate path carries one raw (they are percent-encoded). */
const CONTROL_CHARACTER = /[\u0000-\u001f\u007f]/;

/**
 * The PATH portion: everything before the first `?` or `#`. A `://` only matters
 * there — once the value starts with a single `/` (and carries no backslash or
 * control character) the query and fragment cannot change the origin, so a page
 * whose query carries an unencoded URL (`/board?src=https://x.com/a`) stays a
 * safe same-origin target.
 */
function pathPortion(path: string): string {
  const end = path.search(/[?#]/);
  return end === -1 ? path : path.slice(0, end);
}

export function isSafeRelativePath(path: string | null | undefined): path is string {
  return (
    typeof path === 'string' &&
    path.startsWith('/') &&
    !path.startsWith('//') &&
    !pathPortion(path).includes('://') &&
    !path.includes('\\') &&
    !CONTROL_CHARACTER.test(path)
  );
}

/** Return `path` when it is a safe same-origin relative path, else `fallback`. */
export function safeRedirectPath(
  path: string | null | undefined,
  fallback = '/dashboard',
): string {
  return isSafeRelativePath(path) ? path : fallback;
}
