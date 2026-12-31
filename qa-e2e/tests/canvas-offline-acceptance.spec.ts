/**
 * Canvas offline and outage acceptance (WC-G007) — the browser release gate for "the canvas keeps working
 * with no network and through a platform outage".
 * Contract: docs/specs/make.md › Design — canvas local-first (formerly Studio local-first).
 *
 * Nine proofs against the deployed product using the QA workspace:
 *   1. guest: create a board offline, edit it, reload, reconnect — the work is still there (a guest has no account to
 *      send it to; proof 8 is the drain);
 *   2. a device-held board opens from the library while offline and says it is available offline;
 *   3. a forced 503 on push keeps the edits and drains them when the route clears;
 *   4. a database outage (every API call 503) leaves board edit, reload and the canvas library usable, and a durable
 *      project, which only the server can open, says it could not be opened;
 *   5. signed in: recent workspace boards are seeded on the device, at most 20, and one opens offline;
 *   6. on-device generation with a prepared model (BF_E2E_PREPARED_MODEL=1);
 *   7. a board held only under the pre-replica `builderforce:create:local-<uuid>` key opens and is migrated;
 *   8. a guest board made offline is the account's after sign-in, and drains;
 *   9. an edit made through the REST route from a second context appears when the board is reopened.
 * Dropped media is proved in `canvas-offline-media.spec.ts`.
 *
 * Proofs 3, 6, 8 and 9 send work to the server, so they need a Contributor or higher in the QA workspace (`requireSyncRole`).
 *
 * Run: `pnpm exec playwright test tests/canvas-offline-acceptance.spec.ts` with BF_BASE_URL set.
 */

import { chooseModels, prepareCanvasPage, renameAndSync, renameBoard } from '../src/canvasNavigation';
import { BOARD_PATH, createBoard, OFFLINE_TEST_TIMEOUT, PAGE_LOAD, requireSignedIn, visitOnline } from '../src/canvasOffline';
import { changesWaiting, DRAIN_TIMEOUT, expectDrained, heldBoardIds, orRequestFailed, requireSyncRole, workspaceFetch } from '../src/canvasSyncChecks';
import { randomUUID } from 'node:crypto';
import type { BrowserContext, Page } from '@playwright/test';
import { expect, test } from '../src/sessionFixture';
import { login } from '../src/bf';
import { storageStateFor } from '../src/storageState';

test.skip(!!process.env.BF_PROJECT_ID, 'Builderforce product conformance; skipped in customer-project mode');
test.beforeEach(async ({ page }) => prepareCanvasPage(page));

const DEVICE_BOARD_PATH = /\/create\/local\?[^#]*\bboard=([0-9a-f-]{36})/i;
const SEEDED_RECENT_BOARDS = 20;
/** The prompt a board is started from, which is also its first title. */
const STARTED_BOARD = 'An offline acceptance board';

/** `Local only` turns this device's sync off, by its promise: a board that is to reach the account is started in `Hybrid`. */
async function startCanvasBoard(page: Page, mode: Parameters<typeof chooseModels>[1] = 'Local only'): Promise<string> {
  await page.getByRole('textbox', { name: 'Describe what to build' }).fill(STARTED_BOARD);
  await page.getByRole('button', { name: 'Build it', exact: true }).click();
  await chooseModels(page, mode);
  const boardId = await openedBoard(page);
  // The address comes first and the board is written behind it: on screen, it is on the device too, and the page may be left.
  await expectTitle(page, STARTED_BOARD);
  return boardId;
}

/** Open the board `startCanvasBoard` made and name it, once it has been read from the device: reading it in sets the title. */
async function openAndRename(page: Page, boardId: string, title: string): Promise<void> {
  await page.goto(`/create/${boardId}`);
  await expectTitle(page, STARTED_BOARD);
  await renameBoard(page, title);
}

/** The board the page is sent to: at its own address, or at the device shell when there is no network. */
async function openedBoard(page: Page): Promise<string> {
  await expect(page).toHaveURL(new RegExp(`${BOARD_PATH.source}|${DEVICE_BOARD_PATH.source}`, 'i'), { timeout: PAGE_LOAD });
  return (BOARD_PATH.exec(page.url()) ?? DEVICE_BOARD_PATH.exec(page.url()))![1]!;
}

async function expectTitle(page: Page, title: string): Promise<void> {
  await expect(page.getByTestId('canvas-session-title')).toHaveValue(title, { timeout: PAGE_LOAD });
}

/** Every API call answers 503 (a database outage); static assets and the page itself are untouched. */
async function failApi(context: BrowserContext, status = 503): Promise<void> {
  await context.route('**/api/**', (route) => route.fulfill({ status, json: { error: 'database_unavailable', code: 'database_unavailable' } }));
}

test.describe('Canvas offline and outage acceptance', () => {
  test.describe.configure({ timeout: OFFLINE_TEST_TIMEOUT });

  test('guest: a board created offline survives edit and reload, and is still there on reconnect', async ({ browser, baseURL }) => {
    const context = await browser.newContext({ baseURL, storageState: undefined });
    const page = await context.newPage();
    await prepareCanvasPage(page);
    await visitOnline(page, '/create');

    await context.setOffline(true);
    const boardId = await startCanvasBoard(page);
    await openAndRename(page, boardId, 'Offline guest board');
    await page.reload();
    await expectTitle(page, 'Offline guest board');

    await page.goto(`/create/${boardId}?surface=graph`);
    await expect(page).toHaveURL(new RegExp(`/create/local\\?surface=graph&board=${boardId}`));
    // The Board (there is no surface tab strip — only the World) opens as the World's object panel, the board laid over it.
    await expect(page.getByTestId('agent-world-object')).toBeVisible({ timeout: PAGE_LOAD });
    await expect(page.getByTestId('canvas-board-frame').filter({ visible: true })).toHaveAttribute('data-in-panel', 'true');

    await context.setOffline(false);
    await page.reload();
    await expectTitle(page, 'Offline guest board');
    await context.close();
  });

  test('a device-held board opens from the library offline and is marked available offline', async ({ browser, baseURL }) => {
    const context = await browser.newContext({ baseURL, storageState: undefined });
    const page = await context.newPage();
    await prepareCanvasPage(page);
    await visitOnline(page, '/create');
    const boardId = await startCanvasBoard(page);
    await openAndRename(page, boardId, 'Held board');

    await visitOnline(page, '/create');
    // The board that was opened made the worker keep `/create/new` too, in the background, and its scripts before the page.
    await expect.poll(() => page.evaluate(async () => (await caches.match('/create/new')) !== undefined), { timeout: PAGE_LOAD }).toBe(true);
    await context.setOffline(true);
    await page.reload();
    const card = page.getByRole('listitem').getByRole('link', { name: /held board/i });
    await expect(card).toBeVisible({ timeout: PAGE_LOAD });
    await expect(card).toContainText(/available offline/i);
    await expect(card).toHaveAttribute('href', new RegExp(`/create/local\\?board=${boardId}`));
    await card.click();
    await expect(page).toHaveURL(new RegExp(`board=${boardId}`), { timeout: PAGE_LOAD });
    await expectTitle(page, 'Held board');

    // A new board starts with no network as well. The page leaves for the board it made, possibly before it has finished loading.
    await page.goto('/create/new', { waitUntil: 'commit' });
    expect(await openedBoard(page)).not.toBe(boardId);
    await expect(page.getByTestId('canvas-session-title')).toBeVisible({ timeout: PAGE_LOAD });
    await context.close();
  });

  test('a forced 503 on push keeps the edits, then drains them', async ({ page, bfSession }) => {
    // Three waits for a drain and up to six for a page: about 6.5 minutes when every one is used up.
    test.setTimeout(7 * 60_000);
    requireSignedIn();
    requireSyncRole(bfSession.current);
    let pushes = 0;
    await page.route('**/api/sync/**', (route) => {
      if (!route.request().url().includes('/push')) return route.continue();
      pushes += 1;
      // First without a Retry-After, then with one: both must hold the work, neither may drop it.
      return route.fulfill({ status: 503, headers: pushes > 1 ? { 'Retry-After': '2' } : {}, json: { error: 'database_unavailable' } });
    });
    const boardId = await createBoard(page);
    await renameBoard(page, 'Held through a 503');
    await expect(changesWaiting(page)).toBeVisible();
    // The second attempt comes with the next edit, or on the driver's 30 s timer.
    await expect.poll(() => pushes, { timeout: DRAIN_TIMEOUT }).toBeGreaterThanOrEqual(2);
    await page.reload();
    await expectTitle(page, 'Held through a 503');
    await expect(changesWaiting(page)).toBeVisible({ timeout: PAGE_LOAD });

    await page.unroute('**/api/sync/**');
    await expectDrained(page, boardId, 'Held through a 503');
  });

  test('simulated database 503s leave board editing and the canvas library usable, and report unavailable server-only work', async ({ page }) => {
    requireSignedIn();
    await visitOnline(page, '/create');
    const boardId = await createBoard(page);
    await failApi(page.context());
    await renameBoard(page, 'Edited during an outage');
    await page.reload();
    await expectTitle(page, 'Edited during an outage');

    await page.goto('/create');
    await expect(page.getByRole('heading', { level: 1, name: 'What will you build?' })).toBeVisible({ timeout: PAGE_LOAD });
    await page.goto('/create/build/1');
    // The route's own sentence: the rail's badge also says "offline", so any such word on the page would prove nothing.
    await expect(page.getByRole('alert').filter({ hasText: /couldn.t open this project/i })).toBeVisible({ timeout: PAGE_LOAD });
    expect(boardId).toMatch(/[0-9a-f-]{36}/);
  });

  test('signed in: the recent boards are seeded on the device and one opens offline', async ({ page, context, bfSession }) => {
    requireSignedIn();
    const listed = await workspaceFetch(bfSession.current!, `/api/creation-sessions?status=active&offset=0&limit=${SEEDED_RECENT_BOARDS}`);
    expect(listed.ok).toBe(true);
    const recent = new Set((await listed.json() as { sessions: { id: string }[] }).sessions.map((session) => session.id));
    expect(recent.size, 'the QA workspace needs at least one active board to seed').toBeGreaterThan(0);

    await visitOnline(page, '/create');
    // Seeded: this new browser holds boards it was never shown.
    await expect.poll(async () => (await heldBoardIds(page)).filter((id) => recent.has(id)).length, { timeout: 60_000 }).toBeGreaterThan(0);
    // And seeded in full: the same number held on five readings in a row, 2 s apart.
    const readings: number[] = [];
    await expect.poll(async () => {
      readings.push((await heldBoardIds(page)).length);
      return readings.length >= 5 && new Set(readings.slice(-5)).size === 1;
    }, { timeout: 60_000, intervals: [2_000] }).toBe(true);

    // The library lists every held board as available offline.
    await context.setOffline(true);
    await page.reload();
    const held = page.getByRole('listitem').getByRole('link').filter({ hasText: /available offline/i });
    await expect(held.first()).toBeVisible({ timeout: PAGE_LOAD });
    expect(await held.count()).toBeLessThanOrEqual(SEEDED_RECENT_BOARDS);
    await held.first().click();
    await expect(page).toHaveURL(/\/create\/local\?board=/, { timeout: PAGE_LOAD });
    await expect(page.getByTestId('canvas-session-title')).toBeVisible({ timeout: PAGE_LOAD });
  });

  test('on-device generation with a prepared model saves a rendition offline', async ({ page, context, bfSession }) => {
    test.skip(process.env.BF_E2E_PREPARED_MODEL !== '1', 'needs a prepared on-device model (BF_E2E_PREPARED_MODEL=1)');
    requireSignedIn();
    requireSyncRole(bfSession.current);
    test.setTimeout(10 * 60_000);
    await visitOnline(page, '/create');
    const boardId = await createBoard(page);
    const boardPath = `/api/creation-sessions/${boardId}`;
    await expect.poll(() => orRequestFailed(async () => {
      const response = await workspaceFetch(page, boardPath);
      return response.ok || `HTTP ${response.status}`;
    }), { timeout: DRAIN_TIMEOUT }).toBe(true);
    const sceneId = randomUUID();
    const scene = { engine: 'device', modelId: 'lcm-tiny-sd', prompt: 'A blue circle on a white background', frames: 1, fps: 1 };
    const saved = await workspaceFetch(page, `${boardPath}/graph`, { method: 'PUT', data: {
      objects: [{ id: sceneId, kind: 'scene', canvasData: { x: 120, y: 140 }, content: { kind: 'scene', title: 'Offline model fixture', scene } }],
      connections: [],
    } });
    expect(saved.ok).toBe(true);
    await visitOnline(page, `/create/${boardId}?focus=${sceneId}&surface=scene3d`);
    const sceneSurface = page.locator('[data-surface="scene3d"]');
    await sceneSurface.getByRole('button', { name: 'Make available offline' }).click();
    await expect(sceneSurface.getByRole('status').filter({ hasText: 'Available offline' })).toBeVisible({ timeout: 6 * 60_000 });
    await context.setOffline(true);
    await page.reload();
    await sceneSurface.getByRole('button', { name: 'Generate', exact: true }).click();
    const rendition = sceneSurface.locator('video[src^="blob:"]');
    await expect(rendition).toBeVisible({ timeout: 120_000 });
    // The preview can display an in-memory result before persistence. Reload to prove the saved bytes work.
    await expect(sceneSurface.getByRole('button', { name: 'Generate', exact: true })).toBeEnabled({ timeout: 30_000 });
    await page.reload();
    await expect(rendition).toBeVisible({ timeout: PAGE_LOAD });
  });

  test('a board held only under the pre-replica local key opens and is migrated', async ({ browser, baseURL }) => {
    const context = await browser.newContext({ baseURL, storageState: undefined });
    const page = await context.newPage();
    await prepareCanvasPage(page);
    await visitOnline(page, '/create');

    // The shape an older build wrote: one JSON snapshot per board under `builderforce:create:local-<uuid>`.
    const boardId = randomUUID();
    const legacyKey = `builderforce:create:local-${boardId}`;
    const snapshot = JSON.stringify({
      version: 1, title: 'Legacy local board', updatedAt: new Date().toISOString(),
      nodes: [{ id: randomUUID(), type: 'creation', position: { x: 0, y: 0 }, data: { kind: 'sticky', title: 'Kept from the old build' } }],
      edges: [],
      timeline: [],
    });
    await page.evaluate(([key, value]) => localStorage.setItem(key!, value!), [legacyKey, snapshot]);

    // The import runs at store boot; the old `local-` route id is swapped for the plain board id.
    await page.goto(`/create/local-${boardId}`);
    await expect(page).toHaveURL(new RegExp(`(?<!local-)${boardId}`), { timeout: PAGE_LOAD });
    await expectTitle(page, 'Legacy local board');
    await expect.poll(() => page.evaluate((key) => localStorage.getItem(key), legacyKey)).toBeNull();

    // Migrated means held by the replica: it opens offline with the legacy key gone.
    await context.setOffline(true);
    await page.reload();
    await expectTitle(page, 'Legacy local board');
    await context.close();
  });

  test('sign-in binds a guest board made offline to the account, and it drains', async ({ browser, baseURL, bfSession }) => {
    requireSignedIn();
    requireSyncRole(bfSession.current);
    const context = await browser.newContext({ baseURL, storageState: undefined });
    const page = await context.newPage();
    await prepareCanvasPage(page);
    await visitOnline(page, '/create');

    // From the library's own prompt: `/create/new` is kept for offline use only once a board has been opened online.
    await context.setOffline(true);
    const boardId = await startCanvasBoard(page, 'Hybrid');
    await openAndRename(page, boardId, 'Guest board bound at sign-in');
    await page.reload();
    await expectTitle(page, 'Guest board bound at sign-in');

    // Sign in the way the SPA holds a session (cookies for the middleware, tokens in localStorage).
    await context.setOffline(false);
    const session = await login();
    const state = storageStateFor(session, baseURL!);
    await context.addCookies(state.cookies);
    await page.evaluate((entries) => { for (const { name, value } of entries) localStorage.setItem(name, value); }, state.origins[0]!.localStorage);
    // Opening the board while signed in binds it; the journal then drains to the account.
    await page.goto(`/create/${boardId}`);
    await expectTitle(page, 'Guest board bound at sign-in');
    await expectDrained(page, boardId, 'Guest board bound at sign-in');

    const owned = await workspaceFetch(page, `/api/creation-sessions/${boardId}`);
    expect(owned.status).toBe(200);
    const body = await owned.json() as { session: { title: string; tenantId: string | number }; currentUserId: string };
    expect(body.session.title).toBe('Guest board bound at sign-in');
    expect(String(body.session.tenantId)).toBe(String(session.tenant.id));
    await context.close();
  });

  test('an edit made through the REST route in a second context appears on reopen', async ({ page, bfSession }) => {
    requireSignedIn();
    requireSyncRole(bfSession.current);
    await visitOnline(page, '/create');
    const boardId = await createBoard(page);
    // The server has the first name before the second context replaces it.
    await renameAndSync(page, 'Before the remote edit');

    // Sent from outside the browser: the page's own context holds no trace of the edit.
    const edited = await workspaceFetch(page, `/api/creation-sessions/${boardId}`, { method: 'PATCH', data: { title: 'Edited through REST' } });
    expect(edited.ok).toBe(true);

    await page.goto('/create');
    await page.goto(`/create/${boardId}`);
    await expectTitle(page, 'Edited through REST');
  });
});
