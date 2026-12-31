/**
 * Guards one regression: a document opened in the Canvas turned white in dark mode when it went full screen, because full
 * screen is drawn on <body>, outside the element that defines the canvas palette. Full screen changes the size, never the colours.
 */
import { randomUUID } from 'node:crypto';
import AxeBuilder from '@axe-core/playwright';
import type { Locator } from '@playwright/test';
import { openObjectPicker, prepareCanvasPage } from '../src/canvasNavigation';
import { expect, test } from '../src/sessionFixture';

test.skip(!!process.env.BF_PROJECT_ID, 'Builderforce product conformance; skipped in customer-project mode');
test.use({ storageState: { cookies: [], origins: [] } });

const documentIn = (root: Locator) => root.getByTestId('canvas-page-surface').locator('[contenteditable="true"]');

/** The sheet and a toolbar button. Axe cannot judge a one-letter button, so their colours are compared directly. */
async function documentColours(root: Locator) {
  const colours = (element: Locator) => element.evaluate((node) => {
    const { backgroundColor, color } = getComputedStyle(node);
    return { backgroundColor, color };
  });
  return { sheet: await colours(documentIn(root)), bold: await colours(root.locator('button[data-mark="bold"]')) };
}

for (const theme of ['light', 'dark'] as const) {
  test(`a document keeps its ${theme} colours in full screen`, async ({ page }) => {
    test.setTimeout(90_000);
    await prepareCanvasPage(page);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.addInitScript((mode) => localStorage.setItem('bf-theme', mode), theme);
    await page.goto(`/create/${randomUUID()}?surface=graph`);
    const panel = page.getByTestId('agent-world-object');
    await expect(panel).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);

    const picker = await openObjectPicker(page);
    await picker.locator('input').fill('document');
    await page.getByTestId('canvas-picker-document').click();
    // Adding an object opens its settings, which cover the panel.
    await page.locator('[role="dialog"][data-testid^="canvas-node-panel-"]').getByRole('button', { name: 'Close', exact: true }).click();
    // By keyboard: the selection toolbar can lie over the card's header and take a pointer click.
    await page.getByTestId('canvas-node-document').getByTestId('open-page-surface').first().press('Enter');
    await documentIn(panel).fill('Board update');

    // Both readings are taken at rest: nothing in the document focused, the pointer in the page's corner.
    await documentIn(panel).blur();
    await page.mouse.move(0, 0);
    const inPanel = await documentColours(panel);

    await page.getByTestId('agent-world-object-fullscreen').click();
    const full = page.getByTestId('agent-world-object-full');
    await expect(full).toBeVisible();
    await expect(documentIn(full)).toHaveText('Board update');
    await page.mouse.move(0, 0);
    await expect.poll(() => documentColours(full)).toEqual(inPanel);

    const { violations } = await new AxeBuilder({ page }).include('[data-testid="agent-world-object-full"]').withRules(['color-contrast']).analyze();
    expect(violations).toEqual([]);

    await full.getByRole('button', { name: 'Leave full screen', exact: true }).click();
    await expect(full).toBeHidden();
    await expect(documentIn(panel)).toBeVisible();
  });
}
