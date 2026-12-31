import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '../src/sessionFixture';

const publicPages = ['/', '/login', '/register', '/legal/compliance', '/legal/privacy-rights', '/legal/accessibility'];

for (const path of publicPages) {
  test(`WCAG 2.2 automated audit: ${path}`, async ({ page }) => {
    // Contrast is measured on the settled page: under reduced motion the entry animations do not run.
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(path, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('body')).toBeVisible();
    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(results.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious')).toEqual([]);
  });
}

test('cookie consent is keyboard reachable and GTM is absent before opt-in', async ({ page }) => {
  await page.addInitScript(() => localStorage.removeItem('builderforce-consent-v1'));
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('complementary', { name: 'Your privacy, your choice' })).toBeVisible();
  await expect(page.locator('#builderforce-gtm')).toHaveCount(0);
  const reject = page.getByRole('button', { name: 'Necessary only' });
  await reject.focus();
  await expect(reject).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(reject).toBeHidden();
  await expect(page.locator('#builderforce-gtm')).toHaveCount(0);
});
