/**
 * The app's auth landing pages: `/auth/callback` (OAuth / SSO), `/auth/magic-link` and
 * `/auth/popup-done`. Their redirect URIs name the host they were started on, so every
 * product host serves this route where it lands (`productHosts`' `hostPaths`).
 *
 * Import-free on purpose: the middleware ships in the Worker bundle.
 */
export const AUTH_ROUTE = '/auth';

/** Where an OAuth / SSO sign-in returns with its single-use code. */
export const AUTH_CALLBACK_PATH = `${AUTH_ROUTE}/callback`;
