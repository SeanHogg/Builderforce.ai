/** What the offline Canvas specs share: a page the service worker controls, a new board, and the signed-in guard. */

import { existsSync } from 'node:fs';
import type { Page } from '@playwright/test';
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
  if (path === '/create') await expect(page.getByRole('textbox', { name: 'Describe what to build' })).toBeEditable({ timeout: PAGE_LOAD });
}

export async function createBoard(page: Page): Promise<string> {
  await page.goto('/create/new');
  await expect(page).toHaveURL(BOARD_PATH, { timeout: PAGE_LOAD });
  const title = page.getByTestId('canvas-session-title');
  await expect(title).toBeVisible({ timeout: PAGE_LOAD });
  // The board's own first name: reading the board in sets it, and would replace one typed before.
  await expect(title).toHaveValue('Untitled session', { timeout: PAGE_LOAD });
  return BOARD_PATH.exec(page.url())![1]!;
}
