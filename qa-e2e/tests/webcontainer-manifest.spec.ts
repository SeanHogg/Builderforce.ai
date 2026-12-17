import { test as base, expect, type Page } from '@playwright/test';
import { checkRedisRecovery, redisQueueApp } from '../fixtures/webcontainer-redis';
import { build } from 'esbuild';
import { PGlite } from '@electric-sql/pglite';
import { randomUUID } from 'node:crypto';
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

declare global {
  interface Window {
    referenceTrainingFiles(script: string, onSave: string): Record<string, string>;
    trainingFiles(): Promise<string[]>;
    trainedToken(): Promise<number | null>;
    persistRunWorkspace(files: Record<string, string>): Promise<string>;
    readRunWorkspace(checkpointId: string): Promise<{ files: Record<string, string>; label?: string; transcript: string[] }>;
    installStudioWorkspace(files: Record<string, string>): Promise<void>;
    studioTool(name: string, args?: Record<string, unknown>): Promise<{ ok: boolean; code?: string; running?: boolean; services?: Array<{ id: string; state: string; url?: string }>; diagnostics?: { runningDatabases: number }; declined?: Array<{ detail?: string }> }>;
    runManifestKit(files: Record<string, string>): Promise<void>;
    manifestLogTail(): Promise<Array<{ serviceId: string; text: string }>>;
    manifestTool(tool: string, args: Record<string, unknown>): Promise<Record<string, unknown>>;
    manifestRunSession: {
      services(): Array<{ id: string; state: string; url?: string; error?: string }>;
      url(id: string): string | undefined;
      stop(): Promise<void>;
      logs(): ReadableStream<{serviceId: string; text: string}>;
      checkpoint(): Promise<void>;
    };
  }
}

const root = fileURLToPath(new URL('../../', import.meta.url));
// CI installs only frontend and clients/vscode, so packages/* sources (e.g. agent-workforce) resolve
// their dependencies from these node_modules rather than a per-package install.
const sourceNodePaths = [join(root, 'frontend/node_modules'), join(root, 'clients/vscode/node_modules')];
// ONE set of esbuild options for every in-memory bundle of frontend sources.
// ignoreAnnotations: these single-file bundles inline every dynamic import(), so esbuild wraps the lazily loaded
// modules (and their deps, e.g. zod) in __esm init functions. With package.json `sideEffects` honoured it also drops
// zod's re-export barrels (zod/v4/index.js), leaving @modelcontextprotocol/sdk's top-level `z.custom()` to run
// before zod's init: "TypeError: Class2 is not a constructor". Production (Next) code-splits those imports instead.
const frontendBundle = {
  absWorkingDir: root, tsconfig: 'frontend/tsconfig.json', bundle: true, write: false, nodePaths: sourceNodePaths,
  ignoreAnnotations: true,
} as const;
// The launcher serves the process worker the page talks to, so it must come from the SAME WebContainers install as the
// page under test (bundled from `frontend/`). The VS Code client may pin an older runtime while its publish waits on the API.
const launcherModule = pathToFileURL(join(root, 'frontend/node_modules/@seanhogg/builderforce-webcontainers/dist/launcher/server/index.js')).href;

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

async function launchKit(directory: string, kitName: string, extras: string[], rustApi = false, options: { port?: number; distDir?: string } = {}) {
  const kitModule = join(directory, 'kits.mjs');
  await build({
    stdin: { resolveDir: root, contents: `
      export { composeKit } from './packages/ide-templates/src/kits/index.ts';
      export { admitLaunchManifest } from './clients/vscode/src/composerCommands/admitLaunchManifest.ts';
    ` },
    tsconfig: join(root, 'frontend/tsconfig.json'), outfile: kitModule, nodePaths: sourceNodePaths,
    bundle: true, platform: 'node', format: 'esm',
  });
  const { composeKit, admitLaunchManifest } = await import(pathToFileURL(kitModule).href);
  const kit = composeKit(kitName, extras);
  expect(kit.issues).toEqual([]);
  const projectDir = join(directory, 'project');
  if (rustApi) {
    const manifestPath = '.builderforce/builderforce.json';
    const manifest = JSON.parse(kit.files[manifestPath]);
    manifest.services.api.runtime = 'rust';
    manifest.services.api.command = 'wasmtime run health.wasm';
    kit.files[manifestPath] = JSON.stringify(manifest);
    await mkdir(join(projectDir, 'api'), { recursive: true });
    await copyFile(join(root, 'qa-e2e/fixtures/webcontainer-rust/health.wasm'), join(projectDir, 'api/health.wasm'));
  }
  for (const [name, source] of Object.entries<string>(kit.files)) {
    const path = join(projectDir, name);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, source);
  }

  const { createLocalLauncher } = await import(launcherModule);
  const launcher = await createLocalLauncher({
    ...await admitLaunchManifest({ projectDir }), ...options,
    dotnetBundleDir: process.env.BFWC_DOTNET_BUNDLE,
    tls: { storeDir: join(directory, 'ca') },
  });
  if (rustApi) {
    const bytes = await readFile(join(projectDir, 'api/health.wasm'));
    kit.files['api/health.wasm'] = `data:application/wasm;base64,${bytes.toString('base64')}`;
  }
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

for (const [kit, language] of [
  ['angular-node', 'node'], ['vue-node', 'node'], ['react-fastapi', 'python'], ['react-laravel', 'php'],
  ['react-dotnet', 'dotnet'], ['react-dotnet', 'rust'],
] as const) {
  test(`${kit} serves its ${language} API through the manifest ingress`, async ({ page, directory }) => {
    test.skip(language === 'dotnet' && !process.env.BFWC_DOTNET_BUNDLE, 'Set BFWC_DOTNET_BUNDLE to the extracted .NET runtime.');
    const { launcher } = await launchKit(directory, kit, [], language === 'rust');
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

async function bootProjectRun(page: Page, launcherUrl: string, trainingMaxFiles?: number, projectId = '42', recover = false, surface?: 'studio' | 'canvas') {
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
    ...frontendBundle, format: 'esm',
    entryPoints: ['frontend/src/lib/browserRuntime/codeScan.worker.ts'],
  });
  await page.context().route(address.origin + '/codeScan.worker.ts', route => route.fulfill({
    contentType: 'application/javascript', body: worker.outputFiles[0]!.text,
  }));
  const extension = await build({
    ...frontendBundle, format: 'esm',
    entryPoints: ['frontend/src/lib/training/torchPythonExtension.ts'],
  });
  await page.context().route('**/__bfwc/torch-extension.js', route => route.fulfill({
    contentType: 'application/javascript', body: extension.outputFiles[0]!.text,
  }));
  const inference = await build({
    ...frontendBundle, format: 'esm',
    entryPoints: ['frontend/src/lib/training/checkpointCompletion.worker.ts'],
  });
  await page.context().route(address.origin + '/checkpointCompletion.worker.ts', route => route.fulfill({
    contentType: 'application/javascript', body: inference.outputFiles[0]!.text,
  }));
  const app = await build({
    ...frontendBundle, format: 'iife',
    stdin: { resolveDir: root, contents: `
          ${surface === 'studio' ? `
          import { createWorkspaceApplication } from './frontend/src/components/builder/workspaceApplication';
          import { workspaceApplicationActions } from './frontend/src/components/builder/workspaceApplicationActions';
          import { localFileStore } from './frontend/src/lib/workspace/localFileStore';
          window.installStudioWorkspace = async files => {
            const store = localFileStore('studio-manifest');
            for (const [path, content] of Object.entries(files)) await store.write(path, content);
            const application = createWorkspaceApplication(store, () => {});
            const actions = workspaceApplicationActions(application);
            window.studioTool = (name, args = {}) => actions.find(action => action.name === name).run(args);
          };` : ''}
          ${recover ? `
          import { localFileStore, readLocalWorkspace } from './frontend/src/lib/workspace/localFileStore';
          import { saveLocalCheckpoint, readLocalCheckpoint } from './frontend/src/lib/creationCheckpoints';
          import { writeLocalCreationSession, readLocalCreationSession } from './frontend/src/lib/pendingWork';
          const boardId = '56ac116a-f351-4cfb-b147-20df285813ff';
          window.persistRunWorkspace = async files => {
            const local = localFileStore('recover-project');
            for (const [path, text] of Object.entries(files)) await local.write(path, text);
            await writeLocalCreationSession(boardId, {
              nodes: [], edges: [], timeline: [
                { clientMessageId: crypto.randomUUID(), role: 'user', body: 'update the marker', createdAt: '2026-11-30T00:00:00Z' },
                { clientMessageId: crypto.randomUUID(), role: 'assistant', body: 'marker updated', createdAt: '2026-11-30T00:00:01Z' },
              ],
            });
            return saveLocalCheckpoint('recover-project', 'pre-run', { nodes: [], edges: [] })[0].id;
          };
          window.readRunWorkspace = async id => ({ files: await readLocalWorkspace('recover-project'),
            label: readLocalCheckpoint('recover-project', id)?.label,
            transcript: (await readLocalCreationSession(boardId))?.timeline?.map(row => row.body) ?? [] });
          ` : ''}
      import { startRun, RUN_TARGETS } from './frontend/src/lib/runTarget/runTargetRegistry';
      ${surface === 'canvas' ? `
      import { callBrowserRuntimeMcp } from './frontend/src/lib/runTarget/runtimeTools/browserRuntimeMcp';
      import { defaultBrowserToolDeps } from './frontend/src/lib/runTarget/runtimeTools/browserRuntimeTools';
      import { peekSharedPreviewRuntime, sharedPreviewRuntimeOwner } from './frontend/src/lib/browserRuntime/previewRuntime';
      import { RUN_TARGET_OWNER } from './frontend/src/lib/runTarget/browserRunTarget';
      window.manifestTool = (tool, args) => callBrowserRuntimeMcp({
        projectId: ${JSON.stringify(projectId)}, session: window.manifestRunSession, blueprint: null, declined: []
      }, tool, { projectId: ${Number(projectId)}, ...args }, defaultBrowserToolDeps(peekSharedPreviewRuntime,
        () => sharedPreviewRuntimeOwner() === RUN_TARGET_OWNER));
      ` : ''}
      import { readLogTail } from './frontend/src/lib/runTarget/runtimeTools/logTail';
      window.manifestLogTail = () => readLogTail(window.manifestRunSession.logs(), 60);
      window.runManifestKit = async files => {
        const result = await startRun(null, { projectId: ${JSON.stringify(projectId)}, loadFiles: async () => ({ files, unreadable: [] }) },
          { targets: [RUN_TARGETS.browser], requested: true });
        if (!result.ok) throw Error(JSON.stringify(result.declined));
        window.manifestRunSession = result.session;
      };
    ` },
    define: { 'import.meta.url': JSON.stringify(address.origin + '/run.js'), 'process.env.NEXT_RUNTIME': '""', 'process.env.NODE_ENV': '"production"',
      'process.env.NEXT_PUBLIC_AUTH_API_URL': JSON.stringify(address.origin), 'process.env.NEXT_PUBLIC_PREVIEW_RELAY_URL': JSON.stringify(local.relayUrl), 'process.env': '{}' },
    plugins: [{ name: 'launcher-runtime-options', setup(builder) {
      builder.onLoad({ filter: /[\\/]webcontainersPackage\.ts$/ }, () => ({
        resolveDir: join(root, 'frontend'), contents: `
          import * as wc from '@seanhogg/builderforce-webcontainers';
          export const loadWebcontainersCheck = () => import('@seanhogg/builderforce-webcontainers/check');
          export const loadWebcontainers = async () => ({ ...wc, startPreviewRuntime: options => wc.startPreviewRuntime({
            ...options, cspReportUrl: undefined, previewOrigin: wc.previewOriginTemplate(${JSON.stringify(local.previewOriginTemplate)}),
            ...(${JSON.stringify(local.dotnet?.bundleUrl ? { dotnet: { bundleUrl: local.dotnet.bundleUrl } } : {})}),
            ...(options.python ? { python: { ...options.python, training: { ...options.python.training, maxFiles: ${JSON.stringify(trainingMaxFiles)} } } } : {}),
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

test('Studio Brain authors and operates a manifest application with a private database', async ({ page, directory }) => {
  const { launcher, files } = await launchKit(directory, 'react-node', ['postgres']);
  try {
    await bootProjectRun(page, launcher.url, undefined, '42', false, 'studio');
    const path = '.builderforce/builderforce.json';
    const manifest = JSON.parse(files[path]!);
    const sources = { ...files };
    delete sources[path];
    await page.evaluate(files => window.installStudioWorkspace(files), sources);
    const write = (manifest: unknown) => page.evaluate(manifest =>
      window.studioTool('workspace_application_write_manifest', { manifest: JSON.stringify(manifest) }), manifest);
    const start = () => page.evaluate(() => window.studioTool('workspace_application_start'));
    const status = () => page.evaluate(() => window.studioTool('workspace_application_status'));
    expect(await write({ ...manifest, jobs: { nightly: { availability: 'always-on', schedule: '0 3 * * *', run: { service: 'web', command: 'node job.js' } } } })).toMatchObject({ ok: true });
    expect(await start()).toMatchObject({ ok: false, code: 'serviceDeclined', declined: [{ detail: expect.stringContaining('nightly') }] });
    expect(await write(manifest)).toMatchObject({ ok: true });
    expect(await start()).toMatchObject({ ok: true, running: true });
    await expect.poll(async () => (await status()).services?.find(service => service.id === 'web')?.state, { timeout: 120_000 }).toBe('live');
    const before = await status();
    const url = before.services?.find(service => service.id === 'web')?.url;
    expect(url).toBeTruthy();
    await page.evaluate(url => { const frame = document.createElement('iframe'); frame.id = 'studio-preview'; frame.src = url; document.body.append(frame); }, url!);
    const body = page.frameLocator('#studio-preview').locator('body');
    await expect.poll(() => body.evaluate(async () => (await (await fetch('/api/health')).json()).storage).catch(() => null), { timeout: 90_000 }).toBe('postgres');
    expect(await page.evaluate(() => window.studioTool('workspace_application_restart_service', { serviceId: 'missing' }))).toMatchObject({ ok: false, code: 'unknownService' });
    expect(await page.evaluate(() => window.studioTool('workspace_application_restart_service', { serviceId: 'api' }))).toMatchObject({ ok: true });
    await expect.poll(() => body.evaluate(async () => (await (await fetch('/api/health')).json()).storage).catch(() => null), { timeout: 90_000 }).toBe('postgres');
    expect(await page.evaluate(() => window.studioTool('workspace_application_stop'))).toMatchObject({ ok: true, running: false, services: [] });
    expect(await status()).toMatchObject({ ok: true, running: false });
  } finally { await launcher.close(); }
});

test('IDE Stop unloads the guest and restarting its launcher preserves acknowledged database state', async ({ page, context, directory }) => {
  const distDir = join(directory, 'assets');
  const assetModule = pathToFileURL(join(root, 'clients/vscode/scripts/launcher-assets.mjs')).href;
  (await import(assetModule)).writeIdeLauncherAssets(distDir);
  const registryEntry = join(directory, 'registry.mjs');
  await build({ entryPoints: [join(root, 'clients/vscode/src/composerCommands/folderLaunchers.ts')],
    bundle: true, platform: 'node', format: 'esm', outfile: registryEntry, nodePaths: sourceNodePaths });
  const { FolderLaunchers } = await import(pathToFileURL(registryEntry).href);
  const registry = new FolderLaunchers();
  const start = async (port?: number) => (await launchKit(directory, 'react-node', ['postgres'], false, { port, distDir })).launcher;
  try {
    const first = await registry.start(directory, 'local', start);
    await page.goto(first.url);
    const body = previewBody(page);
    await expect.poll(() => body.evaluate(async () => (await (await fetch('/api/health')).json()).storage,
      undefined, { timeout: 5000 }).catch(() => null), { timeout: 120_000 }).toBe('postgres');
    expect(await body.evaluate(async () => (await fetch('/api/items', { method: 'POST',
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'before IDE Stop' }) })).status)).toBe(201);
    await registry.stop(directory);
    await expect(page).toHaveURL('about:blank', { timeout: 15_000 });
    const second = await registry.start(directory, 'local', start);
    expect(new URL(second.url).origin).toBe(new URL(first.url).origin);
    const next = await context.newPage();
    await next.goto(second.url);
    await expect.poll(() => previewBody(next).evaluate(async () => (await (await fetch('/api/items')).json()).items,
      undefined, { timeout: 5000 }).catch(() => null), { timeout: 120_000 }).toContainEqual(expect.objectContaining({ name: 'before IDE Stop' }));
    await registry.closeAll((error: unknown) => { throw error; });
    await expect(next).toHaveURL('about:blank', { timeout: 15_000 });
  } finally {
    await registry.closeAll((error: unknown) => { throw error; });
  }
});

for (const [kit, language, extras] of [
  ['react-node', 'node', ['postgres']], ['react-fastapi', 'python', []], ['react-laravel', 'php', []],
  ['react-dotnet', 'dotnet', []], ['react-dotnet', 'rust', []], ['react-node', 'nested', []],
  ['react-node', 'journal', []], ['react-node', 'snapshot', []],
] as const) {
  test(`project Run serves ${kit} (${language}) without a stored blueprint`, async ({ page, directory }) => {
    test.skip(language === 'dotnet' && !process.env.BFWC_DOTNET_BUNDLE, 'Set BFWC_DOTNET_BUNDLE to the extracted .NET runtime.');
    const { launcher, files } = await launchKit(directory, kit, [...extras], language === 'rust');
    try {
      const nested = language === 'nested';
      const recover = language === 'journal' || language === 'snapshot';
      const reopen = await bootProjectRun(page, launcher.url, undefined, '42', recover, language === 'node' ? 'canvas' : undefined);
      if (recover) {
        files['.builderforce/builderforce.json'] = JSON.stringify({ version: 1,
          capabilities: { state: { source: language, tempFiles: language === 'snapshot' ? 'durable' : 'ephemeral' } },
          services: { web: { runtime: 'node', command: 'node recover.cjs', port: 8080, role: 'frontend' } },
          ingress: { routes: [{ path: '/', service: 'web' }] },
        });
        files['marker.txt'] = 'baseline';
        files['.env.local'] = 'reference';
        files['recover.cjs'] = `const fs = require('fs'); const scratch=process.env.TMPDIR || '/tmp'; require('http').createServer((req,res) => {
          if (req.method === 'POST') {
            fs.writeFileSync('marker.txt', 'acknowledged');
            fs.mkdirSync(scratch, {recursive:true}); fs.writeFileSync(scratch+'/marker.txt', 'scratch');
            fs.writeFileSync('.env.local','session only');
          }
          res.setHeader('content-type', 'application/json');
          res.end(JSON.stringify({runtime:'node',source:fs.readFileSync('marker.txt','utf8'),
            scratch:fs.existsSync(scratch+'/marker.txt'),credential:fs.readFileSync('.env.local','utf8')}));
        }).listen(8080);`;
      }
      if (nested) {
        const path = '.builderforce/builderforce.json';
        const budget = { cpuMillis: 500, memoryMiB: 256, wallSeconds: 240, storageMiB: 16 };
        files[path] = JSON.stringify({ ...JSON.parse(files[path]!), resourceBudget: budget,
          capabilities: { agents: { maxChildren: 1, maxDepth: 1, tools: [] }, 'child-runtimes': {} },
          children: { worker: 'nested' } });
        files['parent-only.txt'] = 'private parent file';
        files['nested/' + path] = JSON.stringify({ version: 1, resourceBudget: budget, ingress: { routes: [{ path: '/', service: 'web' }] },
          services: { web: { runtime: 'node', command: 'node server.cjs', port: 3000 } } });
        files['nested/child-only.txt'] = 'child file';
        files['nested/server.cjs'] = `const fs = require('fs'); require('http').createServer((req,res) => {
          res.setHeader('Content-Type','application/json'); res.end(JSON.stringify({
            child: fs.existsSync('child-only.txt'), parent: fs.existsSync('parent-only.txt')
          }));
        }).listen(3000);`;
        // The local HTTPS launcher supplies the platform endpoint's grant. Production
        // capacity, competing claims and fencing run against PostgreSQL in the API suite.
        await page.route('**/api/runtime/resource-leases/*', route => route.fulfill({
          json: { validUntil: new Date(Date.now() + 90_000).toISOString() },
        }));
      }
      if (language === 'node') {
        const path = '.builderforce/builderforce.json';
        const manifest = JSON.parse(files[path]!);
        await expect(page.evaluate(files => window.runManifestKit(files), {
          ...files, [path]: JSON.stringify({ ...manifest, egress: ['https://ungranted.example'] }),
        })).rejects.toThrow('egress.0');
        manifest.services.internal = { runtime: 'node', command: 'node internal.js', port: 4317 };
        files[path] = JSON.stringify(manifest);
        files[manifest.services.api.root.replace(/^\/+|\/+$/g, '') + '/verify.js'] = "console.log('manifest verification marker'); process.exit(3)";
        files['internal.js'] = "require('node:http').createServer((req,res)=>res.end('internal')).listen(4317)";
      }
      await page.evaluate(files => window.runManifestKit(files), files);
      try {
        await page.waitForFunction(() => {
          const web = window.manifestRunSession.services().find(service => service.id === 'web');
          if (web?.state === 'failed') throw new Error(web.error);
          return web?.state === 'live' && Boolean(web.url);
        }, undefined, { timeout: 120_000 });
      } catch (error) {
        const logs = await page.evaluate(() => window.manifestLogTail());
        throw new Error([String(error), ...logs.map(line => '[' + line.serviceId + '] ' + line.text)].join('\n'), { cause: error });
      }
      await page.evaluate(() => {
        const frame = document.createElement('iframe');
        frame.id = 'project-preview';
        frame.src = window.manifestRunSession.url('web')!;
        document.body.append(frame);
      });
      if (language === 'node') {
        await page.waitForFunction(() => window.manifestRunSession.services().some(s => s.id === 'internal' && s.state === 'live'));
        const call = (tool: string, args: Record<string, unknown> = {}) =>
          page.evaluate(([tool, args]) => window.manifestTool(tool, args), [tool, args] as const);
        expect(await call('runtime.preview_status')).toMatchObject({ ok: true, holdsRuntime: true });
        expect(await call('runtime.preview_url', { serviceId: 'web' })).toMatchObject({ ok: true, serviceId: 'web' });
        expect(await call('runtime.preview_url', { serviceId: 'internal' })).toMatchObject({ ok: false });
        expect(await call('runtime.preview_logs', { serviceId: 'api' })).toMatchObject({ ok: true, lines: expect.any(Array) });
        expect(await call('runtime.run_verify', { serviceId: 'api', command: 'node verify.js' })).toMatchObject({
          ok: false, results: [{ exitCode: 3, output: expect.stringContaining('manifest verification marker') }],
        });
        expect(await call('runtime.preview_restart', { serviceId: 'unknown' })).toMatchObject({ ok: false });
        expect(await call('runtime.preview_restart', { serviceId: 'api' })).toMatchObject({ ok: true, restarted: true });
        expect(await page.evaluate(() => window.manifestRunSession.url('internal'))).toBeUndefined();
        expect(await page.evaluate(() => window.manifestRunSession.services().find(s => s.id === 'internal')?.url)).toBeUndefined();
      }
      const body = page.frameLocator('#project-preview').locator('body');
      await expect.poll(() => body.evaluate(async () => await (await fetch('/api/health')).json(),
        undefined, { timeout: 5000 }).catch(() => null), { timeout: 60_000 }).toMatchObject({ runtime: nested || recover ? 'node' : language, ...(extras.length ? { storage: 'postgres' } : {}) });
      if (recover) {
        const checkpointId = await page.evaluate(files => window.persistRunWorkspace(files), files);
        expect(await body.evaluate(async () => await (await fetch('/write', { method: 'POST' })).json())).toMatchObject({
          source: 'acknowledged', scratch: true, credential: 'session only',
        });
        await page.evaluate(() => window.manifestRunSession.checkpoint());
        const context = page.context();
        const devtools = await context.newCDPSession(page);
        const crashed = page.waitForEvent('crash');
        void devtools.send('Page.crash').catch(() => undefined);
        await crashed;
        await page.close();

        const replacement = await context.newPage();
        await reopen(replacement);
        const restored = await replacement.evaluate(id => window.readRunWorkspace(id), checkpointId);
        expect(restored.label).toBe('pre-run');
        expect(restored.transcript).toEqual(['update the marker', 'marker updated']);
        expect(restored.files['marker.txt']).toBe('baseline');
        await replacement.evaluate(files => window.runManifestKit(files), restored.files);
        await expect.poll(() => replacement.evaluate(() => window.manifestRunSession.url('web')),
          { timeout: 120_000 }).toBeTruthy();
        const guest = await context.newPage();
        await guest.goto(await replacement.evaluate(() => window.manifestRunSession.url('web')!));
        await expect.poll(() => guest.evaluate(async () => await (await fetch('/state')).json()),
          { timeout: 60_000 }).toMatchObject({
          source: 'acknowledged', scratch: language === 'snapshot', credential: 'reference',
        });
        await replacement.evaluate(() => window.manifestRunSession.stop());
      }
      if (nested) {
        const childUrl = await page.evaluate(() => window.manifestRunSession.url('worker/web'));
        expect(new URL(childUrl!).origin).not.toBe(await body.evaluate(() => location.origin));
        const child = await page.context().newPage();
        await child.goto(childUrl!);
        await expect.poll(() => child.locator('body').innerText()).toContain('"child":true');
        expect(await child.locator('body').innerText()).toContain('"parent":false');
        await page.evaluate(() => window.manifestRunSession.stop());
        expect(await page.evaluate(() => window.manifestRunSession.services()
          .filter(s => s.id.startsWith('worker/')).map(s => s.state))).toEqual(['stopped']);
        await child.close();
      }
    } finally {
      await launcher.close();
    }
  });
}
test('two co-located project runtimes isolate database writes when one renderer terminates', async ({ page, context, directory }) => {
  test.setTimeout(420_000);
  const [firstDir, secondDir] = await Promise.all([
    mkdtemp(join(directory, 'tenant-a-')), mkdtemp(join(directory, 'tenant-b-')),
  ]);
  const scheduler = new PGlite();
  const reserve = 'SELECT outcome, valid_until FROM preview_reserve_resources($1,$2,$3,$4,$5,$6,$7,$8,$9)';
  const budget = { cpuMillis: 1000, memoryMiB: 512, wallSeconds: 600, storageMiB: 32 };
  const units = [budget.cpuMillis, budget.memoryMiB, budget.wallSeconds, budget.storageMiB];
  async function startTenant(host: Page, kit: Awaited<ReturnType<typeof launchKit>>, tenant: number, receipt?: string) {
    const project = tenant * 10;
    // The harness supplies the signed-in tenant per host. Admission and fencing use the production SQL.
    await host.route('**/api/runtime/resource-leases/*', async route => {
      const request = route.request().postDataJSON();
      if (request.projectId !== project) return route.fulfill({ status: 404, json: {} });
      if (route.request().url().endsWith('/release')) {
        await scheduler.query('UPDATE preview_resource_leases SET released=true WHERE tenant_id=$1 AND project_id=$2 AND lease_id=$3 AND owner_id=$4',
          [tenant, project, request.leaseId, request.ownerId]);
        return route.fulfill({ json: { released: true } });
      }
      const b = request.resourceBudget;
      const grant = await scheduler.query<{outcome: string; valid_until: Date}>(reserve, [
        tenant, project, request.leaseId, request.ownerId, request.priorOwner ?? null, b.cpuMillis, b.memoryMiB, b.wallSeconds, b.storageMiB,
      ]);
      const row = grant.rows[0]!;
      return route.fulfill(row.outcome === 'admitted'
        ? { json: { validUntil: row.valid_until } }
        : { status: 409, json: { error: 'resourceBudget.' + row.outcome } });
    });
    await bootProjectRun(host, kit.launcher.url, undefined, String(project));
    if (receipt) await host.evaluate(({ project, receipt }) => sessionStorage.setItem('builderforce.preview.resourceLease.' + project, receipt), { project, receipt });
    const path = '.builderforce/builderforce.json';
    await host.evaluate(files => window.runManifestKit(files), { ...kit.files,
      [path]: JSON.stringify({ ...JSON.parse(kit.files[path]!), resourceBudget: budget }) });
    await host.waitForFunction(() => Boolean(window.manifestRunSession.url('web')), undefined, { timeout: 120_000 });
    await host.evaluate(() => {
      const frame = document.createElement('iframe');
      frame.id = 'tenant-preview';
      frame.src = window.manifestRunSession.url('web')!;
      document.body.append(frame);
    });
  }
  const tenantBody = (host: Page) => host.frameLocator('#tenant-preview').locator('body');
  await scheduler.exec(await readFile(join(root, 'api/migrations/1372_preview_resource_leases.sql'), 'utf8'));
  await scheduler.query('UPDATE preview_resource_limits SET cpu_millis=$1,memory_mib=$2,wall_seconds=$3,storage_mib=$4 WHERE tenant_id=-1', units);
  const first = await launchKit(firstDir, 'react-node', ['postgres']);
  try {
    const second = await launchKit(secondDir, 'react-node', ['postgres']);
    try {
      const neighbor = await context.newPage();
      await Promise.all([startTenant(page, first, 1), startTenant(neighbor, second, 2)]);
      const items = (host: Page) => tenantBody(host).evaluate(async () => {
        const response = await (await fetch('/api/items')).json();
        if (response.storage !== 'postgres') throw new Error('Database is not ready');
        return response.items.map((item: { name: string }) => item.name) as string[];
      }, undefined, { timeout: 5000 }).catch(() => null);
      const add = (host: Page, value: string) => tenantBody(host).evaluate(async (_, name) => (
        await fetch('/api/items', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name }) })
      ).status, value);
      await Promise.all([page, neighbor].map(host => expect.poll(() => items(host), { timeout: 180_000 }).not.toBeNull()));
      const originOf = (host: Page) => tenantBody(host).evaluate(() => location.origin);
      expect(await originOf(page)).not.toBe(await originOf(neighbor));
      expect(await add(page, 'alpha')).toBe(201);
      expect(await add(neighbor, 'bravo')).toBe(201);
      expect(await items(page)).not.toContain('bravo');
      expect(await items(neighbor)).not.toContain('alpha');

      const row = (await scheduler.query<{lease_id: string; owner_id: string}>('SELECT lease_id,owner_id FROM preview_resource_leases WHERE tenant_id=1')).rows[0]!;
      const attempt = async (tenant: number, lease: string, prior: string | null) =>
        (await scheduler.query<{outcome: string}>(reserve, [tenant, tenant * 10, lease, randomUUID(), prior, ...units])).rows[0]!.outcome;
      expect(await attempt(1, randomUUID(), null)).toBe('quota');
      expect(await attempt(2, row.lease_id, row.owner_id)).toBe('unavailable');
      const receipt = await page.evaluate(() => sessionStorage.getItem('builderforce.preview.resourceLease.10'));
      expect(receipt).toBeTruthy();
      const devtools = await context.newCDPSession(page);
      const crashed = page.waitForEvent('crash');
      void devtools.send('Page.crash').catch(() => undefined);
      await crashed;
      await page.close();
      // Re-establish the surviving preview's service-worker route with a read before submitting a write.
      await expect.poll(() => items(neighbor), { timeout: 120_000 }).toContain('bravo');
      expect(await add(neighbor, 'charlie')).toBe(201);
      const recovered = await context.newPage();
      await startTenant(recovered, first, 1, receipt!);
      await expect.poll(() => items(recovered), { timeout: 180_000 }).toContain('alpha');
      expect(await items(recovered)).not.toContain('bravo');
      const owner = (await scheduler.query<{owner_id: string}>('SELECT owner_id FROM preview_resource_leases WHERE lease_id=$1', [row.lease_id])).rows[0];
      expect(owner?.owner_id).not.toBe(row.owner_id);
      expect(await items(neighbor)).toEqual(expect.arrayContaining(['bravo', 'charlie']));
    } finally {
      await second.launcher.close();
    }
  } finally {
    try { await first.launcher.close(); } finally { await scheduler.close(); }
  }
});

test('project Run trains a Python adapter and reloads its persisted checkpoint for local inference', async ({ page, directory }) => {
  const { launcher } = await launchKit(directory, 'react-node', []);
  try {
    await bootProjectRun(page, launcher.url, 4);
    const reference = await build({
      ...frontendBundle, format: 'iife',
      entryPoints: ['qa-e2e/fixtures/webcontainer-training.ts'],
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
    const previewUrl = await page.waitForFunction(() => window.manifestRunSession.url('web') ?? '', undefined, { timeout: 120_000 });
    await page.evaluate(url => {
      const frame = document.createElement('iframe');
      frame.id = 'inference-preview';
      frame.src = url;
      document.body.append(frame);
    }, previewUrl);
    const body = page.frameLocator('#inference-preview').locator('body');
    await expect(body).toHaveText('Local inference', { timeout: 120_000 });
    expect(await body.evaluate(async () => (await fetch('/api/bystander')).json())).toEqual({ granted: false });
    expect(await body.evaluate(async () => (await fetch('/api/inference/denied')).status)).toBe(400);
    const result = await body.evaluate(async () => {
      const response = await fetch('/api/inference/complete');
      return { status: response.status, text: await response.text() };
    });
    expect(result.status, result.text).toBe(200);
    expect(JSON.parse(result.text)).toMatchObject({ model: 'local:training/train', choices: [{ message: { role: 'assistant', content: expect.any(String) } }] });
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
test('browser manifest restores command and HTTP job cursors after a renderer crash', async ({ page, context, directory }) => {
  test.setTimeout(360_000);
  const { launcher } = await launchKit(directory, 'react-node', []);
  try {
    const reopen = await bootProjectRun(page, launcher.url);
    const minute = Math.floor(Date.now() / 60_000) * 60_000;
    const beforeTick = minute + 59_700;
    await page.clock.setFixedTime(beforeTick);
    const files = {
      'builderforce.json': JSON.stringify({
        version: 1, services: { web: { runtime: 'node', command: 'node server.cjs', port: 3000 } },
        ingress: { routes: [{ path: '/', service: 'web' }] },
        jobs: {
          request: { schedule: '* * * * *', invoke: { service: 'web', path: '/tick' } },
          command: { schedule: '* * * * *', run: { service: 'web', command: 'node tick.cjs' } },
        },
      }),
      'server.cjs': [
        "const hits = { command: 0, request: 0, canary: 0 };",
        "require('http').createServer((req, res) => {",
        "  if (req.method === 'POST' && req.url === '/tick') hits.request++;",
        "  if (req.method === 'POST' && req.url === '/command') hits.command++;",
        "  if (req.method === 'POST' && req.url === '/canary') hits.canary++;",
        "  res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(hits));",
        "}).listen(3000);",
      ].join('\n'),
      'tick.cjs': "require('http').request({hostname:'127.0.0.1', port:3000, path:'/command', method:'POST'}, res=>res.resume()).end();",
    };
    await page.evaluate(files => window.runManifestKit(files), files);
    const served = await context.newPage();
    const openService = async (host: Page) => {
      await expect.poll(() => host.evaluate(() => window.manifestRunSession.url('web'))).toBeTruthy();
      await served.goto(await host.evaluate(() => window.manifestRunSession.url('web')!));
    };
    const hits = () => served.evaluate(async () => (await fetch('/status')).json());
    const cursors = (host: Page) => host.evaluate(() => Object.keys(localStorage)
      .filter(key => key.startsWith('bfwc.schedule.'))
      .map(key => JSON.parse(localStorage.getItem(key)!)).sort());
    await openService(page);
    await page.clock.setFixedTime(beforeTick + 60_000);
    await expect.poll(hits, { timeout: 60_000 }).toEqual({ command: 1, request: 1, canary: 0 });
    expect(await cursors(page)).toEqual([minute + 60_000, minute + 60_000]);

    const devtools = await context.newCDPSession(page);
    const crashed = page.waitForEvent('crash');
    void devtools.send('Page.crash').catch(() => undefined);
    await crashed;
    await page.close();

    const replacement = await context.newPage();
    await reopen(replacement);
    expect(await cursors(replacement)).toEqual([minute + 60_000, minute + 60_000]);
    // Replay the same wall-clock minute. A newly declared job must execute it,
    // while the already acknowledged command and HTTP jobs must skip it.
    await replacement.clock.setFixedTime(beforeTick);
    const manifest = JSON.parse(files['builderforce.json']);
    manifest.jobs.canary = { schedule: '* * * * *', invoke: { service: 'web', path: '/canary' } };
    await replacement.evaluate(files => window.runManifestKit(files), {
      ...files, 'builderforce.json': JSON.stringify(manifest),
    });
    await openService(replacement);
    await replacement.clock.setFixedTime(beforeTick + 60_000);
    await expect.poll(hits, { timeout: 60_000 }).toEqual({ command: 0, request: 0, canary: 1 });
    await replacement.clock.setFixedTime(beforeTick + 120_000);
    await expect.poll(hits, { timeout: 100_000 }).toEqual({ command: 1, request: 1, canary: 2 });
    expect(await cursors(replacement)).toEqual(Array(3).fill(minute + 120_000));
    await replacement.evaluate(() => window.manifestRunSession.stop());
    expect(await replacement.evaluate(() => window.manifestRunSession.url('web'))).toBeUndefined();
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
        const url = window.manifestRunSession.url('web');
        if (!url) throw new Error('The web preview stopped before its frame could open.');
        frame.src = url;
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
