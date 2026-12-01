import { expect, type BrowserContext, type Page, type TestInfo } from '@playwright/test';

/** A backend uses the queue's attributed Redis connection. Frontend code receives no login. */
export const redisQueueApp = {
  'builderforce.json': JSON.stringify({
    version: 1,
    resources: { cache: { type: 'redis', persistent: true }, tasks: { type: 'queue', engine: 'redis', on: 'cache' } },
    services: {
      api: { runtime: 'node', command: 'node api.js', port: 3001, uses: ['tasks'] },
      web: { runtime: 'node', role: 'frontend', command: 'node web.js', port: 3000, dependsOn: ['api'] },
    },
    ingress: { routes: [{ path: '/api', service: 'api' }, { path: '/', service: 'web' }] },
  }),
  'web.js': `require('http').createServer((req, res) => {
    res.setHeader('content-type', 'text/html');
    res.end(process.env.REDIS_URL ? 'Unexpected Redis login' : 'Private queue');
  }).listen(3000);`,
  'api.js': `const http = require('http'), net = require('net');
    function frame(args) {
      return '*' + args.length + '\\r\\n' + args.map(x => '$' + Buffer.byteLength(x) + '\\r\\n' + x + '\\r\\n').join('');
    }
    http.createServer((req, res) => {
      // GETs for health or an IDE service tab must never consume a message.
      const operation = req.url.split('/').pop();
      if (req.method !== 'POST' || !['push', 'pop'].includes(operation)) { res.end('ready'); return; }
      const queue = process.env.TASKS_QUEUE, target = new URL(process.env.REDIS_URL);
      const socket = net.connect(Number(target.port), target.hostname);
      let response = '';
      socket.once('connect', () => {
        socket.write(frame(['AUTH', target.username, target.password]) +
          frame(operation === 'push' ? ['RPUSH', queue, 'durable job'] : ['LPOP', queue]));
      });
      socket.on('data', bytes => {
        response += bytes.toString();
        // A scalar, nil/error, or the complete expected bulk reply, even across packets.
        if (/^\\+OK\\r\\n(:[^\\r]+|\\$-1|-[^\\r]+)\\r\\n$/.test(response) || response.endsWith('durable job\\r\\n') || response.startsWith('-')) {
          socket.end(); res.end(response);
        }
      });
      socket.once('error', err => { res.statusCode = 500; res.end(String(err)); });
    }).listen(3001);`,
};

export async function checkRedisRecovery(
  host: 'Browser Run' | 'IDE launcher', page: Page, context: BrowserContext, info: TestInfo,
  launchUrl: string, bootProjectRun: (page: Page, url: string) => Promise<(page: Page) => Promise<void>>,
) {
  const events: string[] = [];
  let active = page;
  let reload: ((page: Page) => Promise<void>) | undefined;
  const open = async (target: Page) => {
    active = target;
    target.on('pageerror', error => events.push(error.message));
    target.on('console', message => {
      if (message.type() === 'error' || message.text().startsWith('[queue-service]')) events.push(message.text());
    });
    let body;
    if (host === 'Browser Run') {
      if (reload) await reload(target);
      else reload = await bootProjectRun(target, launchUrl);
      await target.evaluate(async files => {
        await window.runManifestKit(files);
        void window.manifestRunSession.logs().pipeTo(new WritableStream({
          write(entry) { console.info('[queue-service]', entry.serviceId, entry.text); },
        }));
      }, redisQueueApp);
      await target.waitForFunction(() => {
        const services = window.manifestRunSession.services();
        if (services.some(service => service.state === 'failed')) throw Error(JSON.stringify(services));
        return Boolean(window.manifestRunSession.url('web'));
      }, undefined, { timeout: 120_000 });
      await target.evaluate(() => {
        const frame = document.createElement('iframe');
        frame.id = 'queue-preview';
        const url = window.manifestRunSession.url('web');
        if (!url) throw new Error('The web preview stopped before its frame could open.');
        frame.src = url;
        document.body.append(frame);
      });
      body = target.frameLocator('#queue-preview').locator('body');
    } else {
      await target.goto(launchUrl);
      body = target.frameLocator('iframe').first().locator('body');
    }
    await expect(body).toHaveText('Private queue', { timeout: 120_000 });
    return body;
  };
  try {
    const body = await open(page);
    expect(await body.evaluate(async () => (await fetch('/api/tasks/push', { method: 'POST' })).text())).toBe('+OK\r\n:1\r\n');
    const devtools = await context.newCDPSession(page);
    const crashed = page.waitForEvent('crash');
    void devtools.send('Page.crash').catch(() => undefined);
    await crashed;
    await page.close();
    const restored = await open(await context.newPage());
    expect(await restored.evaluate(async () => (await fetch('/api/tasks/pop', { method: 'POST' })).text())).toBe('+OK\r\n$11\r\ndurable job\r\n');
  } catch (error) {
    if (!active.isClosed()) {
      events.push(await active.locator('body').innerText({ timeout: 3000 }).catch(() => 'Renderer unavailable.'));
      const state = await active.evaluate(() => window.manifestRunSession?.services()).catch(() => null);
      if (state) events.push(JSON.stringify(state));
    }
    const diagnostics = events.slice(-50).join('\n')
      .replace(/(redis:\/\/)[^@\s]+@/g, '$1[redacted]@')
      .replace(/([#?&]token=)[\w-]+/g, '$1[redacted]');
    await info.attach('redis-queue-diagnostics', { contentType: 'text/plain', body: diagnostics });
    throw new Error(`${error instanceof Error ? error.message : String(error)}\n${diagnostics.slice(-4000)}`, { cause: error });
  }
}
