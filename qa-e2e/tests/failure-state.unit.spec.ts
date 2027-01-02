/** What the suite says of a failed page beside its picture. No product page and no sign-in. */
import { expect, test } from '@playwright/test';
import { describePage } from '../src/failureState';

test.skip(!!process.env.BF_PROJECT_ID, 'Builderforce product conformance; skipped in customer-project mode');
test.use({ storageState: { cookies: [], origins: [] } });

test('regression: a failed page says its error screen\'s folded stack and where the keyboard was', async ({ page }) => {
  await page.setContent('<button data-testid="again" aria-label="Try Again">x</button><details><summary>Stack trace</summary><pre>Error: Minified React error #185\n    at draw (a.js:1:2)</pre></details>');
  await page.getByTestId('again').focus();
  const said = await describePage(page);
  expect(said).toContain('button testid=again label=Try Again');
  expect(said).toContain('Minified React error #185');
  expect(said).toContain('at draw');
});

test('regression: the address is said without its query', async ({ page }) => {
  await page.route('https://qa.invalid/**', (route) => route.fulfill({ contentType: 'text/html', body: '<p>here</p>' }));
  await page.goto('https://qa.invalid/create/1?invite=private');
  const said = await describePage(page);
  expect(said).toContain('page: https://qa.invalid/create/1');
  expect(said).not.toContain('private');
});

test('regression: a page that is gone is said to be, and throws nothing', async ({ page }) => {
  await page.close();
  expect(await describePage(page)).toContain('could not be read');
});
