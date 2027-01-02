/** What the offline Canvas specs share: a page the service worker controls, a new board, and the signed-in guard. */

import { existsSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { expectOpenSession } from './canvasNavigation';
import { expect, test } from './sessionFixture';

/** `playwright.anon.config.ts` signs nobody in, whatever session file an earlier run left. */
const SIGNED_IN = process.env.BF_QA_ANONYMOUS !== '1' && existsSync(process.env.BF_STORAGE_STATE ?? '.auth/state.json');

export function requireSignedIn(): void {
  test.skip(!SIGNED_IN, 'needs a signed-in session (.auth/state.json)');
}

export const BOARD_PATH = /\/create\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i;
/** One full page load on the two-core CI runner. */
export const PAGE_LOAD = 30_000;
/** Four to nine full page loads a test, and a two-core runner spends 20 to 50 s on the first few, before any wait for a sync round. */
export const OFFLINE_TEST_TIMEOUT = 240_000;

export async function visitOnline(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  // The shell is precached at install; one reload puts the page itself under the worker.
  await page.reload();
  // Wait for hydration before disabling the network, including the library composer.
  if (path !== '/create') return;
  await expect(page.getByRole('textbox', { name: 'Describe what to build' })).toBeEditable({ timeout: PAGE_LOAD });
  await expectAppKept(page);
}

/** The page loads a session's World ahead within five seconds of starting (`useSessionWorldReady`), so a shorter pause proves nothing. */
const KEPT_FOR = 6_000;

/** The worker holds the app's own files and is fetching no more of them: what a session opens with is on this device. */
async function expectAppKept(page: Page): Promise<void> {
  let kept = 0;
  let since = Date.now();
  await expect.poll(async () => {
    const files = await page.evaluate(async () => {
      const names = (await caches.keys()).filter((name) => name.includes('static-'));
      const entries = await Promise.all(names.map(async (name) => (await (await caches.open(name)).keys()).length));
      return entries.reduce((sum, count) => sum + count, 0);
    });
    if (files !== kept) {
      kept = files;
      since = Date.now();
    }
    return kept > 0 && Date.now() - since >= KEPT_FOR;
  }, { timeout: PAGE_LOAD, intervals: [500], message: 'the service worker keeps the app for offline use' }).toBe(true);
}

export async function createBoard(page: Page): Promise<string> {
  await page.goto('/create/new');
  await expect(page).toHaveURL(BOARD_PATH, { timeout: PAGE_LOAD });
  await expectOpenSession(page, undefined, PAGE_LOAD);
  // The board's own first name: reading the board in sets it, and would replace one typed before.
  await expectOpenSession(page, 'Untitled session', PAGE_LOAD);
  return BOARD_PATH.exec(page.url())![1]!;
}
