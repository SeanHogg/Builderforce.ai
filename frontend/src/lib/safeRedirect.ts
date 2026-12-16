/**
 * Same-origin redirect guard (open-redirect fix — M5).
 *
 * The implementation is `@builderforce/safe-redirect` — the ONE guard the web client
 * and the API share, so the server-side check and this one can never drift. This
 * module only keeps the path the login page, the OAuth callback and `lib/auth.ts`
 * import it by.
 */

export { isSafeRelativePath, safeRedirectPath } from '@builderforce/safe-redirect';
