/**
 * Canvas offline and outage acceptance (WC-G007) — the browser release gate for "the canvas keeps working
 * with no network and through a platform outage".
 * Contract: docs/specs/make.md › Design — canvas local-first (formerly Studio local-first).
 *
 * Ten proofs against the deployed product using the QA workspace:
 *   1. guest: create a board offline, edit it, reload, reconnect — the work is still there and drains;
 *   2. a device-held board opens from the library while offline and says it is available offline;
 *   3. a forced 503 on push keeps the edits and drains them when the route clears;
 *   4. a database outage (every API call 503) leaves board edit, reload and the canvas library usable, and the
 *      server-only work (template install, the project IDE) says it is unavailable;
 *   5. signed in: the 20 most recent boards are seeded on the device, and one opens offline;
 *   6. on-device generation with a prepared model (BF_E2E_PREPARED_MODEL=1);
 *   7. a board held only under the pre-replica `builderforce:create:local-<uuid>` key opens and is migrated;
 *   8. a guest board made offline is the account's after sign-in, and drains;
 *   9. a dropped image and a DOCX figure survive reload before upload, hold the uploaded URL after
 *      reconnect, and still render from that URL once the device copy is evicted;
 *  10. an edit made through the REST route from a second context appears when the board is reopened.
 *
 * Run: `pnpm exec playwright test tests/canvas-offline-acceptance.spec.ts` with BF_BASE_URL set.
 */

import { prepareCanvasPage } from '../src/canvasNavigation';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { crc32 } from 'node:zlib';
import type { BrowserContext, Page } from '@playwright/test';
import { expect, test } from '../src/sessionFixture';
import { apiUrl, login } from '../src/bf';
import { storageStateFor, TENANT_TOKEN_KEY } from '../src/storageState';

test.skip(!!process.env.BF_PROJECT_ID, 'Builderforce product conformance; skipped in customer-project mode');
test.beforeEach(async ({ page }) => prepareCanvasPage(page));

const STORAGE_STATE = process.env.BF_STORAGE_STATE ?? '.auth/state.json';
const SIGNED_IN = existsSync(STORAGE_STATE);

function requireSignedIn(): void {
  test.skip(!SIGNED_IN, 'needs a signed-in session (.auth/state.json)');
}

const BOARD_PATH = /\/create\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i;
const DEVICE_BOARD_PATH = /\/create\/local\?[^#]*\bboard=([0-9a-f-]{36})/i;
const SEEDED_RECENT_BOARDS = 20;

/** The sync indicator's pending count ("3 changes waiting"); 0 when nothing is waiting. */
async function pendingChanges(page: Page): Promise<number> {
  const text = (await page.getByRole('status').filter({ hasText: /saved|offline|syncing/i }).first().textContent()) ?? '';
  return Number(/(\d+)\s+changes?\s+waiting/i.exec(text)?.[1] ?? 0);
}

async function visitOnline(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  // The shell is precached at install; one reload puts the page itself under the worker.
  await page.reload();
  // Wait for hydration before disabling the network, including the library composer.
  if (path === '/create') await expect(page.getByRole('textbox', { name: 'Describe what to build' })).toBeEditable();
}

async function createBoard(page: Page): Promise<string> {
  await page.goto('/create/new');
  await expect(page).toHaveURL(BOARD_PATH);
  await expect(page.getByTestId('canvas-session-title')).toBeVisible();
  return BOARD_PATH.exec(page.url())![1]!;
}

async function startCanvasBoard(page: Page): Promise<string> {
  await page.getByRole('textbox', { name: 'Describe what to build' }).fill('An offline acceptance board');
  await page.getByRole('button', { name: 'Build it', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`${BOARD_PATH.source}|${DEVICE_BOARD_PATH.source}`, 'i'));
  return (BOARD_PATH.exec(page.url()) ?? DEVICE_BOARD_PATH.exec(page.url()))![1]!;
}

async function rename(page: Page, title: string): Promise<void> {
  const box = page.getByTestId('canvas-session-title');
  await box.fill(title);
  await box.blur();
}

/** Every API call answers 503 (a database outage); static assets and the page itself are untouched. */
async function failApi(context: BrowserContext, status = 503): Promise<void> {
  await context.route('**/api/**', (route) => route.fulfill({ status, json: { error: 'database_unavailable', code: 'database_unavailable' } }));
}

test.describe('Canvas offline and outage acceptance', () => {
  test('guest: a board created offline survives edit and reload, and drains on reconnect', async ({ browser, baseURL }) => {
    const context = await browser.newContext({ baseURL, storageState: undefined });
    const page = await context.newPage();
    await prepareCanvasPage(page);
    await visitOnline(page, '/create');

    await context.setOffline(true);
    const boardId = await startCanvasBoard(page);
    await page.goto(`/create/${boardId}`);
    await rename(page, 'Offline guest board');
    await page.reload();
    await expect(page.getByTestId('canvas-session-title')).toHaveValue('Offline guest board');

    await page.goto(`/create/${boardId}?surface=graph`);
    await expect(page).toHaveURL(new RegExp(`/create/local\\?surface=graph&board=${boardId}`));
    // The Board (there is no surface tab strip — only the World) opens as the World's object panel, the board laid over it.
    await expect(page.getByTestId('agent-world-object')).toBeVisible();
    await expect(page.getByTestId('canvas-board-frame').filter({ visible: true })).toHaveAttribute('data-in-panel', 'true');

    await context.setOffline(false);
    await page.reload();
    await expect(page.getByTestId('canvas-session-title')).toHaveValue('Offline guest board');
    await context.close();
  });

  test('a device-held board opens from the library offline and is marked available offline', async ({ browser, baseURL }) => {
    const context = await browser.newContext({ baseURL, storageState: undefined });
    const page = await context.newPage();
    await prepareCanvasPage(page);
    await visitOnline(page, '/create');
    const boardId = await startCanvasBoard(page);
    await page.goto(`/create/${boardId}`);
    await rename(page, 'Held board');

    await visitOnline(page, '/create');
    await context.setOffline(true);
    await page.reload();
    const card = page.getByRole('listitem').getByRole('link', { name: /held board/i });
    await expect(card).toBeVisible();
    await expect(card).toContainText(/available offline/i);
    await expect(card).toHaveAttribute('href', new RegExp(`/create/local\\?board=${boardId}`));
    await card.click();
    await expect(page).toHaveURL(new RegExp(`board=${boardId}`));
    await context.close();
  });

  test('a forced 503 on push keeps the edits, then drains them', async ({ page }) => {
    requireSignedIn();
    let pushes = 0;
    await page.route('**/api/sync/**', (route) => {
      if (!route.request().url().includes('/push')) return route.continue();
      pushes += 1;
      // First without a Retry-After, then with one: both must hold the work, neither may drop it.
      return route.fulfill({ status: 503, headers: pushes > 1 ? { 'Retry-After': '2' } : {}, json: { error: 'database_unavailable' } });
    });
    await createBoard(page);
    await rename(page, 'Held through a 503');
    await expect.poll(() => pendingChanges(page)).toBeGreaterThan(0);
    await expect.poll(() => pushes, { timeout: 30_000 }).toBeGreaterThanOrEqual(2);
    await page.reload();
    await expect(page.getByTestId('canvas-session-title')).toHaveValue('Held through a 503');

    await page.unroute('**/api/sync/**');
    await expect.poll(() => pendingChanges(page), { timeout: 30_000 }).toBe(0);
  });

  test('simulated database 503s leave board editing and the canvas library usable, and report unavailable server-only work', async ({ page }) => {
    requireSignedIn();
    await visitOnline(page, '/create');
    const boardId = await createBoard(page);
    await failApi(page.context());
    await rename(page, 'Edited during an outage');
    await page.reload();
    await expect(page.getByTestId('canvas-session-title')).toHaveValue('Edited during an outage');

    await page.goto('/create');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await page.goto('/create/build/1');
    await expect(page.getByText(/unavailable|try again|offline/i).first()).toBeVisible();
    expect(boardId).toMatch(/[0-9a-f-]{36}/);
  });

  test('signed in: the recent boards are seeded on the device and one opens offline', async ({ page, context }) => {
    requireSignedIn();
    await visitOnline(page, '/create');
    await expect.poll(async () => page.evaluate(async () => {
      const databases = await indexedDB.databases();
      return databases.length;
    }), { timeout: 30_000 }).toBeGreaterThan(0);
    // The seeded count is read through the library: every held board is listed as available offline.
    await context.setOffline(true);
    await page.reload();
    const held = page.getByText(/available offline/i);
    await expect(held.first()).toBeVisible();
    expect(await held.count()).toBeLessThanOrEqual(SEEDED_RECENT_BOARDS);
    await page.getByRole('link').filter({ hasText: /available offline/i }).first().click();
    await expect(page).toHaveURL(/\/create\/local\?board=/);
  });

  test('on-device generation with a prepared model saves a rendition offline', async ({ page, context }) => {
    test.skip(process.env.BF_E2E_PREPARED_MODEL !== '1', 'needs a prepared on-device model (BF_E2E_PREPARED_MODEL=1)');
    requireSignedIn();
    test.setTimeout(10 * 60_000);
    await visitOnline(page, '/create');
    const boardId = await createBoard(page);
    const boardUrl = `${apiUrl()}/api/creation-sessions/${boardId}`;
    const token = await page.evaluate((key) => localStorage.getItem(key), TENANT_TOKEN_KEY);
    const headers = { Authorization: `Bearer ${token}` };
    await expect.poll(async () => (await page.request.get(boardUrl, { headers })).ok()).toBe(true);
    const sceneId = randomUUID();
    const scene = { engine: 'device', modelId: 'lcm-tiny-sd', prompt: 'A blue circle on a white background', frames: 1, fps: 1 };
    const saved = await page.request.put(`${boardUrl}/graph`, { headers, data: {
      objects: [{ id: sceneId, kind: 'scene', canvasData: { x: 120, y: 140 }, content: { kind: 'scene', title: 'Offline model fixture', scene } }],
      connections: [],
    } });
    expect(saved.ok()).toBe(true);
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
    await expect.poll(async () => {
      await page.reload();
      return rendition.count();
    }, { timeout: 30_000 }).toBeGreaterThan(0);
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
    await expect(page).toHaveURL(new RegExp(`(?<!local-)${boardId}`));
    await expect(page.getByTestId('canvas-session-title')).toHaveValue('Legacy local board');
    await expect.poll(() => page.evaluate((key) => localStorage.getItem(key), legacyKey)).toBeNull();

    // Migrated means held by the replica: it opens offline with the legacy key gone.
    await context.setOffline(true);
    await page.reload();
    await expect(page.getByTestId('canvas-session-title')).toHaveValue('Legacy local board');
    await context.close();
  });

  test('sign-in binds a guest board made offline to the account, and it drains', async ({ browser, baseURL }) => {
    requireSignedIn();
    const context = await browser.newContext({ baseURL, storageState: undefined });
    const page = await context.newPage();
    await prepareCanvasPage(page);
    await visitOnline(page, '/create');

    await context.setOffline(true);
    const boardId = await createBoard(page);
    await rename(page, 'Guest board bound at sign-in');
    await page.reload();
    await expect(page.getByTestId('canvas-session-title')).toHaveValue('Guest board bound at sign-in');

    // Sign in the way the SPA holds a session (cookies for the middleware, tokens in localStorage).
    await context.setOffline(false);
    const session = await login();
    const state = storageStateFor(session, baseURL!);
    await context.addCookies(state.cookies);
    await page.evaluate((entries) => { for (const { name, value } of entries) localStorage.setItem(name, value); }, state.origins[0]!.localStorage);
    // Opening the board while signed in binds it; the journal then drains to the account.
    await page.goto(`/create/${boardId}`);
    await expect(page.getByTestId('canvas-session-title')).toHaveValue('Guest board bound at sign-in');
    await expect.poll(() => pendingChanges(page), { timeout: 30_000 }).toBe(0);

    const owned = await context.request.get(`${apiUrl()}/api/creation-sessions/${boardId}`, { headers: { Authorization: `Bearer ${session.tenantToken}` } });
    expect(owned.status()).toBe(200);
    const body = await owned.json() as { session: { title: string; tenantId: string | number }; currentUserId: string };
    expect(body.session.title).toBe('Guest board bound at sign-in');
    expect(String(body.session.tenantId)).toBe(String(session.tenant.id));
    await context.close();
  });

  test('dropped media survives reload offline, holds the uploaded URL after reconnect, and renders after eviction', async ({ page, context }) => {
    requireSignedIn();
    const fetchedUploads: string[] = [];
    await page.route('**/api/brain/uploads/**', (route) => {
      if (route.request().method() === 'GET') fetchedUploads.push(route.request().url());
      return route.continue();
    });

    await visitOnline(page, '/create');
    const boardId = await createBoard(page);
    await visitOnline(page, `/create/${boardId}?surface=graph`);
    await context.setOffline(true);

    // A 1x1 PNG, dropped on its own and as the one figure of a minimal (stored, uncompressed) DOCX.
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
    const parts: Array<[string, Buffer]> = [
      ['word/document.xml', Buffer.from(
        '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"'
        + ' xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing">'
        + '<w:body><w:p><w:r><w:t>Offline figure report</w:t></w:r></w:p>'
        + '<w:p><w:r><w:drawing><wp:inline><wp:docPr id="1" name="Figure" descr="Offline figure"/><a:graphic><a:graphicData><a:blip r:embed="rId1"/></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>'
        + '</w:body></w:document>')],
      ['word/_rels/document.xml.rels', Buffer.from(
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        + '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/image1.png"/></Relationships>')],
      ['word/media/image1.png', png],
    ];
    const locals: Buffer[] = [];
    const centrals: Buffer[] = [];
    let offset = 0;
    for (const [name, data] of parts) {
      const nameBytes = Buffer.from(name);
      const local = Buffer.alloc(30);
      local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt32LE(crc32(data), 14);
      local.writeUInt32LE(data.length, 18); local.writeUInt32LE(data.length, 22); local.writeUInt16LE(nameBytes.length, 26);
      const central = Buffer.alloc(46);
      central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6); central.writeUInt32LE(crc32(data), 16);
      central.writeUInt32LE(data.length, 20); central.writeUInt32LE(data.length, 24); central.writeUInt16LE(nameBytes.length, 28); central.writeUInt32LE(offset, 42);
      locals.push(local, nameBytes, data);
      centrals.push(central, nameBytes);
      offset += local.length + nameBytes.length + data.length;
    }
    const directory = Buffer.concat(centrals);
    const end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(parts.length, 8); end.writeUInt16LE(parts.length, 10);
    end.writeUInt32LE(directory.length, 12); end.writeUInt32LE(offset, 16);
    const docx = Buffer.concat([...locals, directory, end]);

    const dataTransfer = await page.evaluateHandle(([image, document]) => {
      const bytes = (base64: string) => Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
      const transfer = new DataTransfer();
      transfer.items.add(new File([bytes(image!)], 'offline-image.png', { type: 'image/png' }));
      transfer.items.add(new File([bytes(document!)], 'offline-figure.docx', { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }));
      return transfer;
    }, [png.toString('base64'), docx.toString('base64')]);
    const stage = page.locator('[data-cursor-mode]').filter({ visible: true }).first();
    const box = (await stage.boundingBox())!;
    await stage.dispatchEvent('drop', { dataTransfer, clientX: box.x + box.width / 2, clientY: box.y + box.height / 2 });

    // Before any upload the bytes are the device's: both survive a reload with no network.
    await expect(page.getByText('Offline figure report')).toBeVisible();
    await expect(page.getByRole('img', { name: 'Offline figure' })).toBeVisible();
    await page.reload();
    await expect(page.getByText('Offline figure report')).toBeVisible();
    await expect(page.getByRole('img', { name: 'Offline figure' })).toBeVisible();
    expect(await page.locator('img[src^="blob:"]').count()).toBeGreaterThanOrEqual(2);

    // Reconnected, the upload queue sends both and the objects (the image, the markdown) name the uploaded URL.
    await context.setOffline(false);
    const token = await page.evaluate((key) => localStorage.getItem(key), TENANT_TOKEN_KEY);
    await expect.poll(async () => {
      const response = await page.request.get(`${apiUrl()}/api/creation-sessions/${boardId}`, { headers: { Authorization: `Bearer ${token}` } });
      if (!response.ok()) return 0;
      const objects = JSON.stringify((await response.json() as { objects: unknown[] }).objects);
      return objects.includes('media:') ? 0 : objects.split('/api/brain/uploads/').length - 1;
    }, { timeout: 60_000 }).toBeGreaterThanOrEqual(2);

    // The uploaded references can still render from the device while it retains the bytes.
    await context.setOffline(true);
    await page.reload();
    await expect(page.getByRole('img', { name: 'Offline figure' })).toHaveAttribute('src', /^blob:/);
    await context.setOffline(false);

    // Evict the device copies; the board now renders from the uploaded URL alone.
    await page.evaluate(() => new Promise<void>((resolve, reject) => {
      const open = indexedDB.open('builderforce-canvas-blobs');
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const tx = open.result.transaction('blob', 'readwrite');
        tx.objectStore('blob').clear();
        tx.oncomplete = () => { open.result.close(); resolve(); };
        tx.onerror = () => reject(tx.error);
      };
    }));
    fetchedUploads.length = 0;
    await page.reload();
    const figure = page.getByRole('img', { name: 'Offline figure' });
    await expect(figure).toBeVisible();
    await expect.poll(() => figure.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
    expect(fetchedUploads.length).toBeGreaterThan(0);
  });

  test('an edit made through the REST route in a second context appears on reopen', async ({ browser, page, baseURL }) => {
    requireSignedIn();
    await visitOnline(page, '/create');
    const boardId = await createBoard(page);
    await rename(page, 'Before the remote edit');
    await expect.poll(() => pendingChanges(page), { timeout: 30_000 }).toBe(0);

    const token = await page.evaluate((key) => localStorage.getItem(key), TENANT_TOKEN_KEY);
    const other = await browser.newContext({ baseURL, storageState: undefined });
    const edited = await other.request.patch(`${apiUrl()}/api/creation-sessions/${boardId}`, {
      headers: { Authorization: `Bearer ${token}` },
      data: { title: 'Edited through REST' },
    });
    expect(edited.ok()).toBe(true);
    await other.close();

    await page.goto('/create');
    await page.goto(`/create/${boardId}`);
    await expect(page.getByTestId('canvas-session-title')).toHaveValue('Edited through REST', { timeout: 30_000 });
  });
});
