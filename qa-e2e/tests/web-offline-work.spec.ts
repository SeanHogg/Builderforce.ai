import { chromium, expect, test, type BrowserContext, type Page } from '@playwright/test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  NetworkDenialViolation,
  runNetworkDenialScenario,
  type NetworkDenialDriver,
  type OfflineWorkState,
} from '../../packages/local-first/src/networkDenialScenario.js';
import { startFakeSyncServer } from '../../packages/local-first/src/acceptance/fakeSyncServer.js';
import { HTTP_SYNC_PULL_PATH, HTTP_SYNC_PUSH_PATH } from '../../packages/local-first/src/httpSyncTransport.js';
import { accountBrowserRequests, browserRecorderArgs } from '../src/offline/browserRecorder.js';

const API = 'https://api.builderforce.ai';
const WORK_PATH = '/en/work/local';
const PROJECT = 'Packaged offline project';
const TICKET = 'Packaged offline ticket';
const SYNC_ROUTES = new Set([HTTP_SYNC_PULL_PATH, HTTP_SYNC_PUSH_PATH]);

function webOrigin(): string {
  const value = process.env.BF_OFFLINE_WEB_URL;
  if (!value) throw new Error('Set BF_OFFLINE_WEB_URL to the production frontend artifact served by wrangler dev --local');
  const url = new URL(value);
  if (url.protocol !== 'http:' || !['localhost', '127.0.0.1'].includes(url.hostname)) {
    throw new Error('BF_OFFLINE_WEB_URL must name the loopback Wrangler server');
  }
  return url.origin;
}

function fixtureJwt(): string {
  const encode = (value: unknown): string => Buffer.from(JSON.stringify(value)).toString('base64url');
  return `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({ sub: '1', tenantId: 1, exp: Math.floor(Date.now() / 1000) + 600 })}.fixture`;
}

async function runWebScenario(inject: boolean): Promise<OfflineWorkState> {
  const origin = webOrigin();
  const profile = await mkdtemp(join(tmpdir(), 'bf-web-offline-'));
  const server = await startFakeSyncServer().catch(async (error: unknown) => {
    await rm(profile, { recursive: true, force: true, maxRetries: 6 });
    throw error;
  });
  let context: BrowserContext | undefined;
  let page: Page;
  let attempted = () => 0;

  async function boot(): Promise<void> {
    context = await chromium.launchPersistentContext(profile, {
      args: browserRecorderArgs(server.recorderPorts[0]!),
    });
    // Reproduce the HTTPS edge's forwarded protocol on requests to local Wrangler.
    // Shipping middleware can keep its HTTP redirect, and the header stays on loopback.
    await context.route((url) => url.origin === origin, async (route) => {
      const headers = await route.request().allHeaders();
      await route.continue({ headers: { ...headers, 'x-forwarded-proto': 'https' } });
    });
    attempted = accountBrowserRequests(context);
    page = context.pages()[0] ?? await context.newPage();
    await page.goto(`${origin}${WORK_PATH}`);
    await expect(page.getByTestId('local-project-name')).toBeVisible();
  }

  async function read(): Promise<OfflineWorkState> {
    const row = page.getByTestId('local-ticket').filter({ hasText: TICKET });
    await expect(row).toBeVisible();
    return {
      ticketId: await row.getAttribute('data-ticket-id') ?? '',
      chatId: await row.getAttribute('data-chat-id') ?? '',
      status: await row.getAttribute('data-sync-status') ?? '',
    };
  }

  const driver: NetworkDenialDriver = {
    host: 'web',
    boot,
    async act() {
      await page.getByTestId('local-project-name').fill(PROJECT);
      await page.getByTestId('local-project-create').click();
      await page.getByTestId('local-ticket-title').fill(TICKET);
      await page.getByTestId('local-ticket-create').click();
      const identity = await read();
      if (inject) {
        await page.evaluate(async (url) => {
          await fetch(url, { mode: 'no-cors' }).catch(() => undefined);
        }, `${API}/api/offline-acceptance-probe`);
        await expect.poll(() => server.observed().platformConnections).toBeGreaterThan(0);
      }
      return identity;
    },
    async restart() {
      await context?.close();
      await boot();
    },
    read,
    async account() { return { attempted: attempted() }; },
    async observed() { return server.observed(); },
    async grant(identity) {
      // Only the two sync routes are granted and forwarded. The built artifact's endpoint stays unchanged.
      await context!.route(`${API}/api/sync/v1/*`, async (route) => {
        const url = new URL(route.request().url());
        if (!SYNC_ROUTES.has(url.pathname)) return route.abort();
        const headers = {
          'access-control-allow-origin': origin,
          'access-control-allow-headers': 'content-type, authorization',
          'access-control-allow-methods': 'POST, OPTIONS',
        };
        if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
        const response = await route.fetch({ url: `${server.baseUrl}${url.pathname}` });
        await route.fulfill({ response, headers: { ...response.headers(), ...headers } });
      });
      await page.evaluate((token) => {
        localStorage.setItem('bf_web_token', token);
        localStorage.setItem('bf_tenant_token', token);
        localStorage.setItem('bf_user', JSON.stringify({ id: 1 }));
        localStorage.setItem('bf_tenant', JSON.stringify({ id: 1, name: 'Fixture workspace' }));
      }, fixtureJwt());
      await page.reload();
      await page.getByTestId('local-work-sync').click();
      await expect(page.getByTestId('local-ticket').filter({ hasText: TICKET })).toHaveAttribute('data-sync-status', 'synced');
      const events = server.batches().flatMap((batch) => batch.events);
      expect(events).toEqual(expect.arrayContaining([
        expect.objectContaining({ entityType: 'ticket', clientEntityId: identity.ticketId }),
        expect.objectContaining({ entityType: 'chat', clientEntityId: identity.chatId }),
        expect.objectContaining({ entityType: 'chat-ticket-link', payload: expect.objectContaining({
          ticketClientId: identity.ticketId, chatClientId: identity.chatId,
        }) }),
      ]));
    },
  };
  try {
    return await runNetworkDenialScenario(driver);
  } finally {
    await context?.close().catch(() => undefined);
    await server.close();
    await rm(profile, { recursive: true, force: true, maxRetries: 6 });
  }
}

test('Web artifact saves linked work offline across a restart and pushes a single batch', async () => {
  await expect(runWebScenario(false)).resolves.toMatchObject({ status: 'synced' });
});

test('Web denial rejects an injected platform request', async () => {
  await expect(runWebScenario(true)).rejects.toMatchObject({
    name: NetworkDenialViolation.name,
    host: 'web',
    phase: 'act',
  });
});
