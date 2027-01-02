/**
 * `test` for specs that run signed in to Builderforce (self-test mode).
 *
 * Web tokens are short-lived and ROTATE when renewed: the browser swaps the stored
 * token for a successor and the old one is spent. A single storageState snapshot
 * shared by every context therefore breaks as soon as one context renews it — the
 * next context starts from the spent token. So each WORKER holds its own session
 * (one sign-in per worker), every test starts from a freshly renewed token, and a
 * token the page itself rotated during the test is adopted for the next one.
 *
 * Project mode keeps the per-persona storageState the generated specs declare.
 */

import { readFile } from 'node:fs/promises';
import { test as base } from '@playwright/test';
import { baseUrl, login, projectId, renewSession, type BfSession } from './bf';
import { describeOpenPages } from './failureState';
import { storageStateFor, TENANT_TOKEN_KEY, WEB_TOKEN_KEY, type BfStorageState } from './storageState';

interface WorkerSession {
  current: BfSession | null;
}

/** Renew the worker's session; one a test ended (signed out, reached its age) is replaced by a new sign-in. */
async function renewOrSignIn(session: BfSession): Promise<BfSession> {
  try {
    return await renewSession(session);
  } catch (error) {
    console.warn(`[qa-e2e] session renewal refused, signing in again: ${error instanceof Error ? error.message : String(error)}`);
    return login();
  }
}

export const test = base.extend<{ adoptRotatedSession: void; sayFailureState: void }, { bfSession: WorkerSession }>({
  bfSession: [async ({}, use, workerInfo) => {
    let current: BfSession | null = null;
    const initial = process.env.BF_QA_INITIAL_STATE;
    if (initial && process.env.BF_QA_BROWSER_LOGIN === '1' && workerInfo.config.workers === 1 && workerInfo.workerIndex === 0) {
      const state: BfStorageState = JSON.parse(await readFile(initial, 'utf8'));
      const items = state.origins.find((o) => o.origin === new URL(baseUrl()).origin)?.localStorage ?? [];
      const values = new Map(items.map(({ name, value }) => [name, value]));
      const webToken = values.get(WEB_TOKEN_KEY);
      const tenantToken = values.get(TENANT_TOKEN_KEY);
      if (webToken && tenantToken) {
        current = { webToken, tenantToken, user: JSON.parse(values.get('bf_user')!), tenant: JSON.parse(values.get('bf_tenant')!) };
      }
    }
    await use({ current });
  }, { scope: 'worker' }],

  storageState: async ({ storageState, bfSession, baseURL }, use) => {
    // `playwright.anon.config.ts` runs guest cases with no account to sign in.
    if (projectId() != null || process.env.BF_QA_ANONYMOUS === '1') {
      await use(storageState);
      return;
    }
    bfSession.current = bfSession.current ? await renewOrSignIn(bfSession.current) : await login();
    await use(storageStateFor(bfSession.current, baseURL ?? baseUrl()));
  },

  adoptRotatedSession: [async ({ context, bfSession, baseURL }, use) => {
    await use();
    if (projectId() != null || !bfSession.current) return;
    const origin = new URL(baseURL ?? baseUrl()).origin;
    const stored = (await context.storageState()).origins.find((o) => o.origin === origin)?.localStorage ?? [];
    const webToken = stored.find((e) => e.name === WEB_TOKEN_KEY)?.value;
    const tenantToken = stored.find((e) => e.name === TENANT_TOKEN_KEY)?.value;
    if (webToken && webToken !== bfSession.current.webToken) {
      bfSession.current = { ...bfSession.current, webToken, tenantToken: tenantToken ?? bfSession.current.tenantToken };
    }
  }, { auto: true }],

  // It needs the test's own context so that it runs before that context closes.
  sayFailureState: [async ({ context }, use, testInfo) => {
    await use();
    if (testInfo.status === testInfo.expectedStatus) return;
    const body = await describeOpenPages(context.browser()?.contexts() ?? [context]);
    if (body) await testInfo.attach('page state', { body, contentType: 'text/plain' });
  }, { auto: true }],
});

export { expect } from '@playwright/test';
