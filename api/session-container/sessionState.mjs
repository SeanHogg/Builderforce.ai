import { browserSessionState } from './sessionBrowserState.mjs';

export { TENANT_KEY, TENANT_TOKEN_KEY, USER_KEY, WEB_TOKEN_KEY } from './sessionBrowserState.mjs';

/**
 * The browser state a scheduled run signs in with — the run-scoped session the API minted for
 * the schedule's owner (`application/schedule/scheduledRunSession.ts`). Built by the ONE builder the QA self-test also
 * uses (`api/qa-container/browserSessionState.mjs`; `sessionBrowserState.mjs` is its build-time copy, `syncShared.mjs`).
 */
export function sessionStorageState(session) {
  return browserSessionState(session, 60 * 20);
}

/**
 * Why a body's `workforce` spec (WC-G019: the project's files and the API origin the model relay talks to) cannot run,
 * or null. Called after `runBodyProblem`. The API origin must be https (or loopback in dev): the tenant token goes there.
 */
export function workforceBodyProblem(body) {
  const spec = body?.workforce;
  if (!spec || typeof spec !== 'object') return 'missing workforce';
  if (!spec.files || typeof spec.files !== 'object' || Array.isArray(spec.files)) return 'missing workforce files';
  if (typeof spec.apiBaseUrl !== 'string') return 'missing apiBaseUrl';
  try {
    const url = new URL(spec.apiBaseUrl);
    const loopback = url.hostname === 'localhost' || url.hostname === '127.0.0.1';
    if (url.protocol !== 'https:' && !(loopback && url.protocol === 'http:')) return 'apiBaseUrl must be https';
  } catch {
    return 'invalid apiBaseUrl';
  }
  return null;
}

/** Why a /run body cannot run, or null. Never echoes a token. */
export function runBodyProblem(body) {
  if (!body || typeof body !== 'object') return 'missing body';
  if (typeof body.runId !== 'string' || !body.runId) return 'missing runId';
  if (typeof body.sessionUrl !== 'string') return 'missing sessionUrl';
  const s = body.session;
  if (!s || typeof s.webToken !== 'string' || typeof s.tenantToken !== 'string' || typeof s.appBaseUrl !== 'string') return 'missing session';
  // The board must be on the app origin the session is valid for — the tokens never go elsewhere.
  try {
    if (new URL(body.sessionUrl).origin !== new URL(s.appBaseUrl).origin) return 'sessionUrl is not on the app origin';
  } catch {
    return 'invalid url';
  }
  return null;
}
