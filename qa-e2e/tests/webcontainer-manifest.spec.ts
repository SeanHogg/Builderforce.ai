import { test as base, expect, type Page } from '@playwright/test';
import { checkRedisRecovery, redisQueueApp } from '../fixtures/webcontainer-redis';
import { build } from 'esbuild';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

declare global {
  interface Window {
    referenceTrainingFiles(script: string, onSave: string): Record<string, string>;
    trainingFiles(): Promise<string[]>;
    trainingProbeLog: string[];
    trainedToken(): Promise<number | null>;
    runManifestKit(files: Record<string, string>): Promise<void>;
    manifestRunSession: {
      services(): Array<{ id: string; state: string; url?: string; error?: string }>;
      url(id: string): string;
      stop(): Promise<void>;
      logs(): ReadableStream<{serviceId: string; text: string}>;
    };
  }
}

const root = fileURLToPath(new URL('../../', import.meta.url));
const launcherModule = pathToFileURL(join(root, 'clients/vscode/node_modules/@seanhogg/builderforce-webcontainers/dist/launcher/server/index.js')).href;

const test = base.extend<{ directory: string }>({
  directory: async ({}, use) => {
    const directory = await mkdtemp(join(tmpdir(), 'builderforce-manifest-'));
    try {
      await use(directory);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  },
});

test.use({ ignoreHTTPSErrors: true, launchOptions: { args: ['--ignore-certificate-errors'] } });
test.describe.configure({ timeout: 240_000 });

async function launchKit(directory: string, kitName: string, extras: string[]) {
  const kitModule = join(directory, 'kits.mjs');
  await build({
    entryPoints: [join(root, 'packages/ide-templates/src/kits/index.ts')],
    tsconfig: join(root, 'frontend/tsconfig.json'), outfile: kitModule,
    bundle: true, platform: 'node', format: 'esm',
  });
  const { composeKit } = await import(pathToFileURL(kitModule).href);
  const kit = composeKit(kitName, extras);
  expect(kit.issues).toEqual([]);
  const projectDir = join(directory, 'project');
  for (const [name, source] of Object.entries<string>(kit.files)) {
    const path = join(projectDir, name);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, source);
  }

  const { createLocalLauncher } = await import(launcherModule);
  const launcher = await createLocalLauncher({ projectDir, tls: { storeDir: join(directory, 'ca') } });
  return { launcher, files: kit.files as Record<string, string> };
}

const previewBody = (page: Page) => page.frameLocator('iframe').first().locator('body');

for (const host of ['Browser Run', 'IDE launcher'] as const) {
  test(`${host} recovers an acknowledged Redis queue message after renderer termination`, async ({ page, context, directory }, info) => {
    const launcher = await launchReferenceApp(directory, redisQueueApp);
    try {
      await checkRedisRecovery(host, page, context, info, launcher.url, bootProjectRun);
    } finally {
      await launcher.close();
    }
  });
}

for (const [kit, language] of [['react-fastapi', 'python'], ['react-laravel', 'php']] as const) {
  test(`${kit} serves its API through the manifest ingress`, async ({ page, directory }) => {
    const { launcher } = await launchKit(directory, kit, []);
    try {
      await page.goto(launcher.url);
      await expect.poll(async () => previewBody(page).evaluate(async () =>
        (await (await fetch('/api/health')).json()).runtime, undefined, { timeout: 5000 }).catch(() => null),
        { timeout: 180_000 }).toBe(language);
    } finally {
      await launcher.close();
    }
  });
}

test('the packaged IDE launcher copies live resource and security diagnostics', async ({ page, context, directory }) => {
  const { launcher } = await launchKit(directory, 'react-node', []);
  try {
    await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(launcher.url).origin });
    await page.goto(launcher.url);
    await expect.poll(() => previewBody(page).evaluate(async () => (await (await fetch('/api/health')).json()).runtime,
      undefined, { timeout: 5000 }).catch(() => null), { timeout: 120_000 }).toBe('node');
    await page.getByRole('button', { name: 'Copy diagnostics' }).click();
    const report = await page.evaluate(() => navigator.clipboard.readText());
    expect(report).toMatch(/Processes: [1-9]/);
    expect(report).toMatch(/Listening ports: [1-9]/);
    expect(report).toContain('## Security events');
  } finally {
    await launcher.close();
  }
});

test('react-node recovers an acknowledged Postgres write after renderer termination', async ({ page, context, directory }) => {
  const { launcher } = await launchKit(directory, 'react-node', ['postgres']);
  try {
    await page.goto(launcher.url);
    const body = previewBody(page);
    await expect.poll(async () => body.evaluate(async () =>
      (await (await fetch('/api/health')).json()).storage, undefined, { timeout: 5000 }).catch(() => null),
      { timeout: 120_000 }).toBe('postgres');

    const name = 'recovered item';
    const status = await body.evaluate(async (_, name) => (await fetch('/api/items', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name }),
    })).status, name);
    expect(status).toBe(201);
    const devtools = await context.newCDPSession(page);
    const crashed = page.waitForEvent('crash');
    void devtools.send('Page.crash').catch(() => undefined);
    await crashed;
    await page.close();

    const replacement = await context.newPage();
    await replacement.goto(launcher.url);
    await expect.poll(async () => previewBody(replacement).evaluate(async (_, name) => {
      const { items, storage } = await (await fetch('/api/items')).json();
      return storage === 'postgres' && items.some((item: { name: string }) => item.name === name);
    }, name, { timeout: 5000 }).catch(() => false), { timeout: 120_000 }).toBe(true);
  } finally {
    await launcher.close();
  }
});

async function bootProjectRun(page: Page, launcherUrl: string, trainingMaxFiles?: number) {
  const address = new URL(launcherUrl);
  const token = new URLSearchParams(address.hash.slice(1)).get('token')!;
  const response = await page.request.get(new URL('/__bf/launch.json', address).href, {
    headers: { 'x-bfwc-launch-token': token },
  });
  expect(response.ok()).toBeTruthy();
  const local = await response.json();

  // Run the product entry on the local HTTPS host. Bind the three deployment-specific
  // endpoints (origins, host Worker and telemetry) to the launcher's own settings.
  const worker = await build({
    absWorkingDir: root, tsconfig: 'frontend/tsconfig.json', bundle: true, write: false, format: 'esm',
    entryPoints: ['frontend/src/lib/browserRuntime/codeScan.worker.ts'],
  });
  await page.context().route(address.origin + '/codeScan.worker.ts', route => route.fulfill({
    contentType: 'application/javascript', body: worker.outputFiles[0]!.text,
  }));
  const extension = await build({
    absWorkingDir: root, tsconfig: 'frontend/tsconfig.json', bundle: true, write: false, format: 'esm',
    entryPoints: ['frontend/src/lib/training/torchPythonExtension.ts'],
  });
  await page.context().route('**/__bfwc/torch-extension.js', route => route.fulfill({
    contentType: 'application/javascript', body: extension.outputFiles[0]!.text,
  }));
  const inference = await build({
    absWorkingDir: root, tsconfig: 'frontend/tsconfig.json', bundle: true, write: false, format: 'esm',
    entryPoints: ['frontend/src/lib/training/checkpointCompletion.worker.ts'],
  });
  await page.context().route(address.origin + '/checkpointCompletion.worker.ts', route => route.fulfill({
    contentType: 'application/javascript', body: inference.outputFiles[0]!.text,
  }));
  const app = await build({
    absWorkingDir: root, tsconfig: 'frontend/tsconfig.json', bundle: true, write: false, format: 'iife',
    stdin: { resolveDir: root, contents: `
      import { startRun, RUN_TARGETS } from './frontend/src/lib/runTarget/runTargetRegistry';
      window.runManifestKit = async files => {
        const result = await startRun(null, { projectId: '42', loadFiles: async () => ({ files, unreadable: [] }) },
          { targets: [RUN_TARGETS.browser], requested: true });
        if (!result.ok) throw Error(JSON.stringify(result.declined));
        window.manifestRunSession = result.session;
      };
    ` },
    define: { 'import.meta.url': JSON.stringify(address.origin + '/run.js'), 'process.env.NEXT_RUNTIME': '""', 'process.env.NODE_ENV': '"production"',
      'process.env.NEXT_PUBLIC_PREVIEW_RELAY_URL': JSON.stringify(local.relayUrl), 'process.env': '{}' },
    plugins: [{ name: 'launcher-runtime-options', setup(builder) {
      builder.onLoad({ filter: /[\\/]webcontainersPackage\.ts$/ }, () => ({
        resolveDir: join(root, 'frontend'), contents: `
          import * as wc from '@seanhogg/builderforce-webcontainers';
          export const loadWebcontainersCheck = () => import('@seanhogg/builderforce-webcontainers/check');
          export const loadWebcontainers = async () => ({ ...wc, startPreviewRuntime: options => wc.startPreviewRuntime({
            ...options, cspReportUrl: undefined, previewOrigin: wc.previewOriginTemplate(${JSON.stringify(local.previewOriginTemplate)}),
            ...(${JSON.stringify(local.dotnet?.bundleUrl ? { dotnet: { bundleUrl: local.dotnet.bundleUrl } } : {})}),
            python: { ...options.python, training: { ...options.python.training, maxFiles: ${JSON.stringify(trainingMaxFiles)} } },
            node: { workerUrl: ${JSON.stringify(local.hostWorkerUrl)} },
          }) });
        `,
      }));
    } }],
  });
  // Drop the launch token so this page hosts only the project Run under test.
  const loadPage = async (target: Page) => {
    await target.goto(address.origin);
    await target.evaluate(app.outputFiles[0]!.text);
  };
  await loadPage(page);
  return loadPage;
}

for (const [kit, language, extras] of [
  ['react-node', 'node', ['postgres']], ['react-fastapi', 'python', []], ['react-laravel', 'php', []],
] as const) {
  test(`project Run serves ${kit} without a stored blueprint`, async ({ page, directory }) => {
    const { launcher, files } = await launchKit(directory, kit, [...extras]);
    try {
      await bootProjectRun(page, launcher.url);
      await page.evaluate(files => window.runManifestKit(files), files);
      await page.waitForFunction(() => {
        const web = window.manifestRunSession.services().find((service: { id: string }) => service.id === 'web');
        if (web?.state === 'failed') throw new Error(web.error);
        return web?.state === 'live' && Boolean(web.url);
      }, undefined, { timeout: 120_000 });
      await page.evaluate(() => {
        const frame = document.createElement('iframe');
        frame.id = 'project-preview';
        frame.src = window.manifestRunSession.url('web');
        document.body.append(frame);
      });
      const body = page.frameLocator('#project-preview').locator('body');
      await expect.poll(() => body.evaluate(async () => await (await fetch('/api/health')).json(),
        undefined, { timeout: 5000 }).catch(() => null), { timeout: 60_000 }).toMatchObject({ runtime: language, ...(extras.length ? { storage: 'postgres' } : {}) });
    } finally {
      await launcher.close();
    }
  });
}

test('project Run trains a Python adapter and reloads its persisted checkpoint for local inference', async ({ page, directory }) => {
  const { launcher } = await launchKit(directory, 'react-node', []);
  try {
    await bootProjectRun(page, launcher.url, 4);
    const reference = await build({
      absWorkingDir: root, tsconfig: 'frontend/tsconfig.json', bundle: true, write: false, format: 'iife',
      nodePaths: [join(root, 'frontend/node_modules')], entryPoints: ['qa-e2e/fixtures/webcontainer-training.ts'],
    });
    await page.evaluate(reference.outputFiles[0]!.text);
    const script = await readFile(join(root, 'qa-e2e/fixtures/webcontainer-training.py'), 'utf8');
    await page.evaluate(source => window.runManifestKit(window.referenceTrainingFiles(source,
      'while not bfwc.training.checkpoint_requested(): pass')), script);
    await expect.poll(() => page.evaluate(async () => {
      const service = window.manifestRunSession.services().find(s => s.id === 'train');
      if (service?.state === 'failed') throw Error(service.error);
      return window.trainedToken();
    }), { timeout: 180_000 }).toBeGreaterThanOrEqual(0);
    await page.evaluate(() => {
      window.trainingProbeLog = [];
      void window.manifestRunSession.logs().pipeTo(new WritableStream({
        write(entry) { window.trainingProbeLog.push(entry.serviceId + ' ' + entry.text); },
      }));
    });
    await expect.poll(() => page.evaluate(() => window.trainingProbeLog), { timeout: 90_000 }).toEqual(expect.arrayContaining([
      expect.stringContaining('bystander MODEL GRANT false'), expect.stringContaining('inference DENIED 400'),
      expect.stringContaining('inference COMPLETION '),
    ]));
    const completion = await page.evaluate(() => JSON.parse(window.trainingProbeLog.find(line => line.includes('inference COMPLETION '))!.split('COMPLETION ')[1]!));
    expect(completion).toMatchObject({ model: 'local:training/train', choices: [{ message: { role: 'assistant', content: expect.any(String) } }] });
    const before = await page.evaluate(() => window.trainedToken());
    await page.evaluate(() => window.manifestRunSession.stop());
    expect(await page.evaluate(() => window.manifestRunSession.services().every(s => s.state === 'stopped'))).toBe(true);
    expect(await page.evaluate(() => window.trainedToken())).toBe(before);
    // Start another training process after stop. Its fifth file exceeds the configured checkpoint budget.
    await page.evaluate(source => window.runManifestKit(window.referenceTrainingFiles(source,
      'with open(checkpoint_dir + "/over-budget.txt", "w") as f: f.write("overflow")\nbfwc.training.save()')), script);
    await expect.poll(() => page.evaluate(() => window.manifestRunSession.services().find(s => s.id === 'train')?.state),
      { timeout: 120_000 }).toMatch(/^(failed|stopped|completed)$/);
    expect(await page.evaluate(() => window.trainingFiles())).toEqual(['adapter_config.json', 'adapter_model.safetensors', 'base_model.safetensors', 'tokenizer.json']);
    expect(await page.evaluate(() => window.trainedToken())).toBe(before);
  } finally {
    await launcher.close();
  }
});
async function launchReferenceApp(directory: string, files: Record<string, string>) {
  const projectDir = join(directory, 'reference');
  for (const [name, source] of Object.entries(files)) {
    const path = join(projectDir, name);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, source);
  }
  const { createLocalLauncher } = await import(launcherModule);
  return createLocalLauncher({ projectDir, tls: { storeDir: join(directory, 'ca') } });
}

const bucketApp = {
  'builderforce.json': JSON.stringify({
    version: 1,
    resources: { files: { type: 'object-storage' } },
    services: {
      api: { runtime: 'node', role: 'backend', command: 'node api.js', port: 3001, uses: ['files'] },
      web: { runtime: 'node', role: 'frontend', command: 'node web.js', port: 3000, dependsOn: ['api'] },
    },
    ingress: { routes: [{ path: '/api', service: 'api' }, { path: '/', service: 'web' }] },
  }),
  'web.js': `require('http').createServer((q, s) => {
    s.setHeader('content-type', 'text/html');
    s.end('<html><body>' + (process.env.S3_ENDPOINT ? 'unexpected bucket grant' : 'Private bucket') + '</body></html>');
  }).listen(3000);`,
  'api.js': `require('http').createServer(async (q, s) => {
    try {
      const bucket = q.url.includes('undeclared') ? 'other' : process.env.FILES_BUCKET;
      const response = await fetch(process.env.S3_ENDPOINT + '/' + bucket + '/message', {
        method: q.method, ...(q.method === 'PUT' ? { body: 'acknowledged object' } : {}),
      });
      s.writeHead(response.status); s.end(await response.text());
    } catch (error) { s.writeHead(500); s.end(String(error)); }
  }).listen(3001);`,
};

for (const host of ['Browser Run', 'IDE launcher']) {
  test(host + ' recovers its private manifest bucket after renderer loss', async ({ page, context, directory }) => {
    test.setTimeout(360_000);
    const launcher = await launchReferenceApp(directory, bucketApp);
    let reload: ((target: Page) => Promise<void>) | undefined;
    const open = async (target: Page) => {
      if (host === 'IDE launcher') {
        await target.goto(launcher.url);
        const body = previewBody(target);
        await expect(body).toHaveText('Private bucket', { timeout: 120_000 });
        return body;
      }
      if (reload) await reload(target);
      else reload = await bootProjectRun(target, launcher.url);
      await target.evaluate(files => window.runManifestKit(files), bucketApp);
      await target.waitForFunction(() => Boolean(window.manifestRunSession.url('web')), undefined, { timeout: 120_000 });
      await target.evaluate(() => {
        const frame = document.createElement('iframe');
        frame.id = 'bucket-preview';
        frame.src = window.manifestRunSession.url('web');
        document.body.append(frame);
      });
      const body = target.frameLocator('#bucket-preview').locator('body');
      await expect(body).toHaveText('Private bucket', { timeout: 120_000 });
      return body;
    };
    try {
      const body = await open(page);
      expect(await body.evaluate(async () => (await fetch('/api/object', { method: 'PUT' })).status)).toBe(200);
      expect(await body.evaluate(async () => (await fetch('/api/undeclared')).status)).toBe(404);
      const devtools = await context.newCDPSession(page);
      const crashed = page.waitForEvent('crash');
      void devtools.send('Page.crash').catch(() => undefined);
      await crashed;
      await page.close();
      const replacement = await context.newPage();
      const recovered = await open(replacement);
      expect(await recovered.evaluate(async () => (await fetch('/api/object')).text())).toBe('acknowledged object');
    } finally {
      await launcher.close();
    }
  });
}
