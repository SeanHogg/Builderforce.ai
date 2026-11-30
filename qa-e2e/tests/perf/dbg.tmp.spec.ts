import { openPerfPage, test } from './lib/fixtures';
test('dbg', async ({ browser, harness, config }) => {
  test.setTimeout(120_000);
  const context = await browser.newContext();
  const { page } = await openPerfPage(context, harness, 'webcontainer');
  const t0 = Date.now();
  page.on('request', (r) => { if (r.url().includes('/__bfwc/perf')) console.log(Date.now() - t0, 'REQ', r.url()); });
  page.on('response', (r) => { if (r.url().includes('/__bfwc/perf')) console.log(Date.now() - t0, 'RESP', r.status(), r.url(), r.fromServiceWorker()); });
  await page.evaluate((relayUrl) => (window as any).perfWebContainer.dbgBoot({ relayUrl }), config.relayUrl);
  console.log(Date.now() - t0, 'booted');
  await page.waitForTimeout(36000);
});
