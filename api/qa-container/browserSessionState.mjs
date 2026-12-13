/**
 * The ONE builder of the Playwright `storageState` a container signs in with — the keys `frontend/src/lib/auth.ts` reads.
 * Used by the QA self-test (`selfTestState.mjs`) and the scheduled-session runner (`session-container/sessionState.mjs`,
 * which receives this file as a build-time copy: `session-container/syncShared.mjs`, since each image's build context is
 * its own folder).
 *
 * The state is written for the app's OWN origin only (`appBaseUrl`), never for a site the run later navigates to.
 */

/** The localStorage / cookie keys the SPA reads (`frontend/src/lib/auth.ts`). */
export const WEB_TOKEN_KEY = 'bf_web_token';
export const TENANT_TOKEN_KEY = 'bf_tenant_token';
export const USER_KEY = 'bf_user';
export const TENANT_KEY = 'bf_tenant';

/**
 * @param session `{appBaseUrl, webToken, tenantToken, user, tenant, ttlSeconds?}` — the run-scoped session the API minted.
 * @param defaultSeconds cookie lifetime for a bundle that predates `ttlSeconds`; the API's session TTL is the truth.
 */
export function browserSessionState(session, defaultSeconds) {
  const { hostname, origin } = new URL(session.appBaseUrl);
  const cookieSeconds = Number.isFinite(session.ttlSeconds) && session.ttlSeconds > 0 ? session.ttlSeconds : defaultSeconds;
  const cookie = (name, value) => ({
    name, value, domain: hostname, path: '/',
    expires: Math.floor(Date.now() / 1000) + cookieSeconds,
    httpOnly: false, secure: hostname !== 'localhost', sameSite: 'Lax',
  });
  return {
    cookies: [cookie(WEB_TOKEN_KEY, session.webToken), cookie(TENANT_TOKEN_KEY, session.tenantToken)],
    origins: [{
      origin,
      localStorage: [
        { name: WEB_TOKEN_KEY, value: session.webToken },
        { name: TENANT_TOKEN_KEY, value: session.tenantToken },
        { name: USER_KEY, value: JSON.stringify(session.user) },
        { name: TENANT_KEY, value: JSON.stringify(session.tenant) },
      ],
    }],
  };
}
