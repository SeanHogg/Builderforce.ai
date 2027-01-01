import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '../src/sessionFixture';

const publicPages = ['/', '/login', '/register', '/legal/compliance', '/legal/privacy-rights', '/legal/accessibility'];

// These are a guest's pages. Signed in, the audit of `/` gave a different result from one try to the next.
test.use({ storageState: { cookies: [], origins: [] } });

for (const { theme, path } of ['dark', 'light'].flatMap((theme) => publicPages.map((path) => ({ theme, path })))) {
  test(`WCAG 2.2 automated audit: ${path} (${theme} theme)`, async ({ page }) => {
    // The boot script in the root layout reads this before the first paint.
    await page.addInitScript((value) => localStorage.setItem('bf-theme', value), theme);
    // Contrast is measured on the settled page: under reduced motion the entry animations do not run.
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(path, { waitUntil: 'load' });
    await expect(page.locator('body')).toBeVisible();
    await expect(page).toHaveURL((url) => url.pathname === path);
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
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
