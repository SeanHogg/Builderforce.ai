/**
 * The browser state a SELF-TEST exploration signs in with (AUTH-G025).
 *
 * The API hands the container a real, revocable session for the tenant's QA agent
 * (`selfTest` in the claim bundle: a web token, a tenant token, the user and tenant the
 * SPA keeps beside them, and the app origin the session is valid for). This builds the
 * Playwright `storageState` from it — the exact keys `frontend/src/lib/auth.ts` reads.
 *
 * Two rules, both pinned by `selfTestState.test.mjs`:
 *   - the state is written for the app's OWN origin only (`appBaseUrl`), never for
 *     whatever site the run later navigates to;
 *   - the runner's own capability token is never an input here, so it can never reach
 *     browser storage — this function takes the `selfTest` object and nothing else.
 */

/** The localStorage / cookie keys the SPA reads (`frontend/src/lib/auth.ts`). */
export const WEB_TOKEN_KEY = 'bf_web_token';
export const TENANT_TOKEN_KEY = 'bf_tenant_token';
export const USER_KEY = 'bf_user';
export const TENANT_KEY = 'bf_tenant';

/** Fallback only for a bundle that predates `ttlSeconds`; the API's session TTL is the truth. */
const DEFAULT_COOKIE_SECONDS = 60 * 90;

export function selfTestState(selfTest) {
  const { hostname, origin } = new URL(selfTest.appBaseUrl);
  // The cookies expire with the session they carry (the API's TTL, passed in the bundle).
  const cookieSeconds = Number.isFinite(selfTest.ttlSeconds) && selfTest.ttlSeconds > 0 ? selfTest.ttlSeconds : DEFAULT_COOKIE_SECONDS;
  const localStorage = [
    { name: WEB_TOKEN_KEY, value: selfTest.webToken },
    { name: TENANT_TOKEN_KEY, value: selfTest.tenantToken },
    { name: USER_KEY, value: JSON.stringify(selfTest.user) },
    { name: TENANT_KEY, value: JSON.stringify(selfTest.tenant) },
  ];
  const cookie = (name, value) => ({
    name, value, domain: hostname, path: '/',
    expires: Math.floor(Date.now() / 1000) + cookieSeconds,
    httpOnly: false, secure: hostname !== 'localhost', sameSite: 'Lax',
  });
  return {
    cookies: [cookie(WEB_TOKEN_KEY, selfTest.webToken), cookie(TENANT_TOKEN_KEY, selfTest.tenantToken)],
    origins: [{ origin, localStorage }],
  };
}

/**
 * The session for this run, from the claim bundle: the persona login for a customer site is
 * handled by the caller; a self-test gets {@link selfTestState}; anything else runs
 * UNAUTHENTICATED (undefined) — never with the runner token.
 */
export function selfTestStateFor(bundle) {
  return bundle && bundle.selfTest ? selfTestState(bundle.selfTest) : undefined;
}

/**
 * Why a run must NOT start, or null. A re-claim of a running self-test returns `selfTest: null`
 * (the session is minted once, at the queued → running transition), and a self-test has no
 * credential and no target — so it would fall through to driving the API origin
 * UNAUTHENTICATED. That is never a run: it is reported as an error instead.
 */
export function unauthenticatedRunRefusal(bundle) {
  if (bundle.credential || bundle.selfTest || bundle.target) return null;
  return 'The self-test session was not issued to this runner (a resumed run holds none), so it cannot sign in. Re-run the exploration.';
}

/** Where a run drives the browser: the app itself for a self-test, else the target, else the API origin. */
export function runBaseUrlFor(bundle, apiBaseUrl) {
  const base = bundle.selfTest ? bundle.selfTest.appBaseUrl : (bundle.target?.baseUrl ?? apiBaseUrl);
  return base.replace(/\/$/, '');
}
