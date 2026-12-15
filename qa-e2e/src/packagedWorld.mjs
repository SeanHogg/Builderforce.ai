/** Exercise the installed extension's actual chat webview and the panel it opens. */
import { readFile } from 'node:fs/promises';
import { strict as assert } from 'node:assert';
import { chromium } from '@playwright/test';

const [portFile] = process.argv.slice(2);
const port = Number((await readFile(portFile, 'utf8')).split(/\r?\n/)[0]);
assert.ok(Number.isInteger(port) && port > 0 && port <= 65535, 'invalid disposable VS Code debugger port');
const browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);

async function visible(selector) {
  const deadline = Date.now() + 45_000;
  let frames = [];
  while (Date.now() < deadline) {
    frames = browser.contexts().flatMap(ctx => ctx.pages().flatMap(page => page.frames()));
    for (const frame of frames) {
      const item = frame.locator(selector).first();
      if (await item.isVisible().catch(() => false)) return item;
    }
    await new Promise(resolve => setTimeout(resolve, 150));
  }
  throw new Error(`Missing ${selector} in ${frames.length} workbench frames`);
}
try {
  const icon = await visible('button[aria-label="Open the visualization beside the chat"]');
  await icon.click();
  const world = await visible('[data-testid="agent-world-drawer"]');
  for (const tab of ['Needs you', 'Chats', 'Agents', 'Selected', 'Reviews', 'Changes', 'Places']) {
    assert.ok(await world.getByRole('tab', { name: tab, exact: true }).count(), `missing World tab ${tab}`);
  }
  const shell = await visible('[data-testid="agent-world-surface"]');
  assert.equal(await shell.locator('xpath=ancestor::*[contains(@class, "bf-viz")]').count(), 0, 'legacy Visualizer wrapper is still mounted');
  // The stage must never be plain grey: a canvas, the veil card, or a non-ready site sign has to appear.
  await visible('.aw-stage canvas, .aw-veil, [data-testid="agent-world-site-sign"]:not([data-status="ready"])');
  const collapse = world.locator('button.aw-chevron');
  await collapse.click();
  assert.equal(await world.getAttribute('data-open'), 'false');
  await collapse.click();
  await world.getByRole('tab', { name: 'Places', exact: true }).click();
  assert.ok(await world.getByRole('tabpanel').isVisible(), 'places drawer opened');
  assert.equal(await shell.locator('[data-testid="agent-world-drawer"]').count(), 1);
  process.stdout.write('Packaged Visualizer icon opened the shared Agent World.\n');
  // Disconnect this test process. VS Code owns the browser and closes it after the extension-host assertions.
  process.exit(0);
} catch (error) {
  console.error(error);
  process.exit(1);
}
