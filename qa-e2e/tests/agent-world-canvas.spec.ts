import { expect, test } from '@playwright/test';

test.skip(!!process.env.BF_PROJECT_ID, 'Builderforce product conformance');
test.use({ storageState: { cookies: [], origins: [] } });

test('a new board keeps its 3D World mounted through Flat and the App drawer', async ({ page }) => {
  await page.goto('/create/new');
  await expect(page).toHaveURL(/\/create\/(?:local-)?[a-f0-9-]{20,}/);
  const world = page.getByTestId('agent-world-surface');
  const canvas = world.locator('canvas');
  await expect(canvas).toBeVisible();
  const original = await canvas.elementHandle();
  const flat = world.getByRole('button', { name: 'Flat', exact: true });
  await expect(flat).toHaveAttribute('aria-pressed', 'false');
  await flat.click();
  await expect(world.getByRole('button', { name: '3D', exact: true })).toHaveAttribute('aria-pressed', 'true');
  const destinations = world.locator('.aw-destinations');
  await destinations.locator('summary').click();
  await destinations.getByRole('button', { name: 'App', exact: true }).click();
  await expect(world.getByTestId('agent-world-drawer').getByTestId('canvas-object-panel')).toBeVisible();
  await expect(canvas).toHaveCount(1);
  expect(await canvas.evaluate((current, previous) => current === previous, original)).toBe(true);
});
