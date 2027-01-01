/**
 * Canvas offline acceptance for media (WC-G007): a dropped image and a DOCX figure survive reload before upload, hold the
 * uploaded URL after reconnect, and still render from that URL once the device copy is evicted.
 * The other proofs are in `canvas-offline-acceptance.spec.ts`.
 *
 * It sends work to the server, so it needs a Contributor or higher in the QA workspace (`requireSyncRole`).
 *
 * Run: `pnpm exec playwright test tests/canvas-offline-media.spec.ts` with BF_BASE_URL set.
 */

import { openPlace, prepareCanvasPage } from '../src/canvasNavigation';
import { createBoard, OFFLINE_TEST_TIMEOUT, PAGE_LOAD, requireSignedIn, visitOnline } from '../src/canvasOffline';
import { DRAIN_TIMEOUT, orRequestFailed, requireSyncRole, workspaceFetch } from '../src/canvasSyncChecks';
import { expect, test } from '../src/sessionFixture';
import { PIXEL_PNG, wordDocumentWithFigure } from '../src/wordFigureFixture';

test.skip(!!process.env.BF_PROJECT_ID, 'Builderforce product conformance; skipped in customer-project mode');
test.beforeEach(async ({ page }) => prepareCanvasPage(page));

test.describe('Canvas offline and outage acceptance', () => {
  test.describe.configure({ timeout: OFFLINE_TEST_TIMEOUT });

  test('dropped media survives reload offline, holds the uploaded URL after reconnect, and renders after eviction', async ({ page, context, bfSession }) => {
    requireSignedIn();
    requireSyncRole(bfSession.current);
    const fetchedUploads: string[] = [];
    await page.route('**/api/brain/uploads/**', (route) => {
      if (route.request().method() === 'GET') fetchedUploads.push(route.request().url());
      return route.continue();
    });

    await visitOnline(page, '/create');
    const boardId = await createBoard(page);
    await visitOnline(page, `/create/${boardId}`);
    // The board itself is on screen before the network goes: a page still loading is not a board being worked on.
    const stage = page.locator('[data-tour="creation-board"]').filter({ visible: true }).first();
    await expect(stage).toBeVisible({ timeout: PAGE_LOAD });
    await context.setOffline(true);

    // The PNG on its own, and as the one figure of a Word document.
    const dataTransfer = await page.evaluateHandle(([image, document]) => {
      const bytes = (base64: string) => Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
      const transfer = new DataTransfer();
      transfer.items.add(new File([bytes(image!)], 'offline-image.png', { type: 'image/png' }));
      transfer.items.add(new File([bytes(document!)], 'offline-figure.docx', { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }));
      return transfer;
    }, [PIXEL_PNG.toString('base64'), wordDocumentWithFigure('Offline figure report', 'Offline figure').toString('base64')]);
    const box = (await stage.boundingBox())!;
    await stage.dispatchEvent('drop', { dataTransfer, clientX: box.x + box.width / 2, clientY: box.y + box.height / 2 });

    // Before any upload the bytes are the device's: both survive a reload with no network.
    const figure = page.getByRole('img', { name: 'Offline figure' });
    // The image card paints its picture on a canvas, which takes the picture's own size (one pixel) once it has been read.
    const picture = page.locator('canvas[aria-label="Preview of offline-image.png"]');
    const paintedWidth = () => picture.evaluate((canvas: HTMLCanvasElement) => canvas.width);
    // What an object holds is drawn only while it is open, so each one is opened by its name, again after every reload.
    const openDropped = async (name: 'offline-figure.docx' | 'offline-image.png') => {
      await expect(page.getByTestId('agent-world-surface')).toBeVisible({ timeout: PAGE_LOAD });
      await openPlace(page, name);
    };
    await openDropped('offline-figure.docx');
    await expect(page.getByText('Offline figure report')).toBeVisible({ timeout: PAGE_LOAD });
    await expect(figure).toBeVisible();
    await page.reload();
    await openDropped('offline-figure.docx');
    await expect(page.getByText('Offline figure report')).toBeVisible({ timeout: PAGE_LOAD });
    await expect(figure).toHaveAttribute('src', /^blob:/);
    await openDropped('offline-image.png');
    await expect(picture).toBeVisible();
    await expect.poll(paintedWidth).toBe(1);

    // Reconnected, the upload queue sends both and the objects (the image, the markdown) name the uploaded URL.
    await context.setOffline(false);
    await expect.poll(() => orRequestFailed(async () => {
      const response = await workspaceFetch(page, `/api/creation-sessions/${boardId}`);
      if (!response.ok) return `HTTP ${response.status}`;
      const objects = JSON.stringify((await response.json() as { objects: unknown[] }).objects);
      return objects.includes('media:') ? 0 : objects.split('/api/brain/uploads/').length - 1;
    }), { timeout: DRAIN_TIMEOUT }).toBeGreaterThanOrEqual(2);

    // The uploaded references can still render from the device while it retains the bytes.
    await context.setOffline(true);
    await page.reload();
    await openDropped('offline-figure.docx');
    await expect(figure).toHaveAttribute('src', /^blob:/, { timeout: PAGE_LOAD });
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
    await openDropped('offline-figure.docx');
    await expect(figure).toBeVisible({ timeout: PAGE_LOAD });
    await expect.poll(() => figure.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
    await openDropped('offline-image.png');
    await expect.poll(paintedWidth).toBe(1);
    expect(fetchedUploads.length).toBeGreaterThan(0);
  });
});
