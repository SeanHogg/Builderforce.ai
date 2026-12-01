import { chromium, expect, test, type BrowserContext, type Page, type Worker } from '@playwright/test';
import { execFile } from 'node:child_process';
import { createHash, X509Certificate } from 'node:crypto';
import { access, mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:https';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { NetworkDenialViolation, runDeniedWorkPhase, runNetworkDenialScenario, type NetworkDenialDriver, type OfflineWorkState } from '../../packages/local-first/src/networkDenialScenario.js';
import { startFakeSyncServer } from '../../packages/local-first/src/acceptance/fakeSyncServer.js';
import { accountBrowserRequests, browserRecorderArgs, logBrowserPlatformRequests } from '../src/offline/browserRecorder.js';

const TICKET = 'Packaged offline task';
const SYNC_PATH = '/api/sync/v1/push';
const TOKEN_PATH = '/api/auth/tenant-api-key-token';
const run = promisify(execFile);

/** Only this ephemeral certificate is trusted by the disposable extension profile. */
async function startRovrGateway(profile: string, fakeSyncBase: string) {
  const keyPath = join(profile, 'fixture.key');
  const certPath = join(profile, 'fixture.pem');
  const opensslArgs = ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1',
    '-subj', '/CN=builderforce.ai', '-addext', 'subjectAltName=DNS:builderforce.ai', '-keyout', keyPath, '-out', certPath];
  try {
    await run('openssl', opensslArgs);
  } catch (error) {
    if (process.platform !== 'win32' || (error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    await run(join(process.env.ProgramFiles ?? 'C:/Program Files', 'Git/usr/bin/openssl.exe'), opensslArgs);
  }
  const [key, cert] = await Promise.all([readFile(keyPath), readFile(certPath)]);
  const fingerprint = createHash('sha256').update(new X509Certificate(cert).publicKey.export({ type: 'spki', format: 'der' })).digest('base64');
  let connections = 0;
  const unexpected: string[] = [];
  const server = createServer({ key, cert }, async (request, response) => {
    const path = request.url;
    if (request.method === 'POST' && path === `/gateway${TOKEN_PATH}`) {
      request.resume();
      response.writeHead(200, { 'content-type': 'application/json' });
      response.end(JSON.stringify({ token: 'fixture-token', tenantId: 7, userId: 'offline-account' }));
      return;
    }
    // A signed-in, online panel lists the account's chats for its history rollup (App.tsx
    // `serverChats`) on every sign-in / list change — a legitimate authenticated read that
    // scales with panel renders, so it is an expected endpoint rather than a leak.
    if (request.method === 'GET' && path === '/gateway/api/brain/chats' && request.headers.authorization === 'Bearer fixture-token') {
      request.resume();
      response.writeHead(200, { 'content-type': 'application/json' });
      response.end('[]');
      return;
    }
    if (request.method === 'POST' && path === `/gateway${SYNC_PATH}` && request.headers.authorization === 'Bearer fixture-token') {
      try {
        const body: Buffer[] = [];
        for await (const chunk of request) body.push(Buffer.from(chunk));
        const replay = await fetch(`${fakeSyncBase}${SYNC_PATH}`, {
          method: 'POST', headers: { 'content-type': 'application/json' }, body: Buffer.concat(body),
        });
        response.writeHead(replay.status, { 'content-type': 'application/json' });
        response.end(await replay.text());
      } catch {
        response.writeHead(502).end();
      }
      return;
    }
    request.resume();
    unexpected.push(`${request.method} ${request.headers.host ?? 'builderforce.ai'}${path}`);
    response.writeHead(404).end();
  });
  server.on('connection', () => { connections += 1; });
  await new Promise<void>((done, fail) => { server.once('error', fail).listen(0, '127.0.0.1', done); });
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Rovr TLS fixture did not get a TCP port');
  return {
    port: address.port,
    fingerprint,
    connections: () => connections,
    unexpected,
    async close() {
      server.closeAllConnections();
      await new Promise<void>((done, fail) => server.close((error) => error ? fail(error) : done()));
    },
  };
}

async function runRovr(inject: boolean): Promise<void> {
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
  let platformLog = (): string[] => [];
  let gateway: Awaited<ReturnType<typeof startRovrGateway>> | undefined;
  let granted = false;
  let configured = false;

  async function setStorage(values: Record<string, unknown>): Promise<void> {
    await worker.evaluate(async (values) => {
      const chrome = (globalThis as unknown as {
        chrome: { storage: { local: { set(items: Record<string, unknown>): Promise<void> } } };
      }).chrome;
      await chrome.storage.local.set(values);
    }, values);
  }

  async function boot(): Promise<void> {
    const recorderPort = server.recorderPorts[0]!;
    const gatewayPort = gateway?.port ?? recorderPort;
    const recorderArgs = browserRecorderArgs(recorderPort).map((arg) => arg.replace(
      `MAP builderforce.ai 127.0.0.1:${recorderPort}`, `MAP builderforce.ai 127.0.0.1:${gatewayPort}`,
    ));
    context = await chromium.launchPersistentContext(profile, {
      channel: 'chromium',
      locale: 'en-US',
      args: [...recorderArgs, ...(gateway ? [`--ignore-certificate-errors-spki-list=${gateway.fingerprint}`] : []),
        `--disable-extensions-except=${directory}`, `--load-extension=${directory}`],
    });
    attempted = accountBrowserRequests(context);
    platformLog = logBrowserPlatformRequests(context);
    worker = context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker');
    if (gateway && !configured) {
      await setStorage({
        'settings.taskProjectId': 42,
        'policy.inferenceMode': 'local-only', 'policy.synchronize': false, 'policy.authenticate': false,
        'policy.connectedFeatures': false, 'policy.gatewayInference': false,
      });
      configured = true;
    }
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
    if (!inject) gateway = await startRovrGateway(profile, server.baseUrl);
    const driver: NetworkDenialDriver = {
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
      async observed() {
        const observed = server.observed();
        const gatewayTraffic = (granted ? gateway?.unexpected.length : gateway?.connections()) ?? 0;
        // Name the offenders: gateway requests that were not the token exchange / authenticated push,
        // and every browser-seen platform request that bypassed the gateway for the recorder.
        const viaRecorder = platformLog().filter((line) => !line.split(' ')[1]!.startsWith('builderforce.ai/'));
        return {
          ...observed,
          platformConnections: observed.platformConnections + gatewayTraffic,
          unexpected: granted ? [...(gateway?.unexpected.map((line) => `gateway ${line}`) ?? []), ...viaRecorder.map((line) => `recorder ${line}`)] : [],
        };
      },
      async grant() {
        granted = true;
        await setStorage({
          'session.key': 'offline-fixture-key', 'session.tenantId': 7, 'session.userId': 'offline-account',
          'policy.inferenceMode': 'hybrid', 'policy.synchronize': true,
        });
        await expect.poll(() => server.batches().length, { timeout: 20_000 }).toBe(1);
        // A workspace change clears the current selection. The panel restores its
        // only chat when reopened, allowing the same durable task to be checked.
        await page.reload();
        await page.getByRole('tab', { name: 'Tasks', exact: true }).click();
        await expect.poll(async () => {
          await page.getByRole('button', { name: 'Refresh', exact: true }).click();
          return page.locator('[data-ticket-id]').filter({ hasText: TICKET }).getAttribute('data-sync-status', { timeout: 1000 }).catch(() => null);
        }, { timeout: 15_000 }).toBe('synced');
      },
    };
    if (inject) await runDeniedWorkPhase(driver);
    else {
      const result = await runNetworkDenialScenario(driver);
      const [batch] = server.batches();
      expect(batch?.events.map((event) => event.entityType)).toEqual(['chat', 'ticket', 'chat-ticket-link']);
      expect(batch?.events[1]).toMatchObject({ clientEntityId: result.ticketId, payload: { projectId: '42' } });
      expect(batch?.events[2]).toMatchObject({ payload: { ticketClientId: result.ticketId, chatClientId: batch?.events[0]?.clientEntityId } });
    }
  } finally {
    await context?.close().catch(() => undefined);
    try {
      await Promise.all([gateway?.close(), server.close()]);
    } finally {
      await rm(profile, { recursive: true, force: true, maxRetries: 6 });
    }
  }
}

test('Rovr package keeps a linked task pending across restart and replays one canonical batch after grant', async () => {
  await runRovr(false);
});

test('Rovr denial rejects an injected service worker request', async () => {
  await expect(runRovr(true)).rejects.toMatchObject({ name: NetworkDenialViolation.name, host: 'rovr', phase: 'act' });
});
