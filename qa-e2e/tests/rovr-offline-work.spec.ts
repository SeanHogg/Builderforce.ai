import { chromium, expect, test, type BrowserContext, type Page, type Worker } from '@playwright/test';
import { access, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { NetworkDenialViolation, runDeniedWorkPhase, type OfflineWorkState } from '../../packages/local-first/src/networkDenialScenario.js';
import { startFakeSyncServer } from '../../packages/local-first/src/acceptance/fakeSyncServer.js';
import { accountBrowserRequests, browserRecorderArgs } from '../src/offline/browserRecorder.js';

const TICKET = 'Packaged offline task';

async function runRovrDenied(inject: boolean): Promise<void> {
  const extension = process.env.BF_OFFLINE_ROVR_DIR;
  if (!extension) throw new Error('Set BF_OFFLINE_ROVR_DIR to the extracted package-rovr ZIP');
  const directory = resolve(extension);
  await access(join(directory, 'manifest.json'));
  const profile = await mkdtemp(join(tmpdir(), 'bf-rovr-offline-'));
  const server = await startFakeSyncServer().catch(async (error: unknown) => {
    await rm(profile, { recursive: true, force: true, maxRetries: 6 });
    throw error;
  });
  let context: BrowserContext | undefined;
  let page: Page;
  let worker: Worker;
  let attempted = () => 0;

  async function boot(): Promise<void> {
    context = await chromium.launchPersistentContext(profile, {
      channel: 'chromium',
      locale: 'en-US',
      args: [...browserRecorderArgs(server.recorderPorts[0]!),
        `--disable-extensions-except=${directory}`, `--load-extension=${directory}`],
    });
    attempted = accountBrowserRequests(context);
    worker = context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker');
    const panel = new URL('/sidepanel.html', worker.url()).toString();
    page = context.pages()[0] ?? await context.newPage();
    await page.goto(panel);
    await page.getByRole('tab', { name: 'Tasks', exact: true }).click();
  }

  async function read(): Promise<OfflineWorkState> {
    const row = page.locator('[data-ticket-id]').filter({ hasText: TICKET });
    await expect(row).toBeVisible();
    const status = await row.getAttribute('data-sync-status');
    return {
      ticketId: await row.getAttribute('data-ticket-id') ?? '',
      chatId: await row.getAttribute('data-chat-id') ?? '',
      status: status === 'queued' ? 'pending' : status ?? '',
    };
  }

  try {
    await runDeniedWorkPhase({
      host: 'rovr',
      boot,
      async act() {
        const tasks = page.getByRole('tab', { name: 'Tasks', exact: true });
        await page.locator('#rovr-task-title').fill(TICKET);
        await page.locator('#rovr-task-title').press('Enter');
        await expect(tasks).toHaveAttribute('aria-selected', 'false');
        await tasks.click();
        await expect.poll(async () => {
          await page.getByRole('button', { name: 'Refresh', exact: true }).click();
          return page.locator('[data-ticket-id]').filter({ hasText: TICKET }).count();
        }).toBe(1);
        const identity = await read();
        if (inject) {
          await worker.evaluate(() => fetch('https://api.builderforce.ai/api/offline-acceptance-probe').catch(() => undefined));
          await expect.poll(() => server.observed().platformConnections).toBeGreaterThan(0);
        }
        return identity;
      },
      async restart() {
        await context?.close();
        await boot();
      },
      read,
      async account() {
        const workerAccount = await page.evaluate(async () => {
          const chrome = (globalThis as unknown as {
            chrome: { runtime: { sendMessage(message: unknown): Promise<{ attempted: number }> } };
          }).chrome;
          return chrome.runtime.sendMessage({ type: 'rovr.diagnostics.networkAccount' });
        });
        if (typeof workerAccount?.attempted !== 'number') throw new Error('Rovr worker request account missing');
        return { attempted: Math.max(workerAccount.attempted, attempted()) };
      },
      async observed() { return server.observed(); },
    });
  } finally {
    await context?.close().catch(() => undefined);
    await server.close();
    await rm(profile, { recursive: true, force: true, maxRetries: 6 });
  }
}

test('Rovr package keeps a linked task pending across a browser restart with zero platform traffic', async () => {
  await runRovrDenied(false);
});

test('Rovr denial rejects an injected service worker request', async () => {
  await expect(runRovrDenied(true)).rejects.toMatchObject({ name: NetworkDenialViolation.name, host: 'rovr', phase: 'act' });
});
