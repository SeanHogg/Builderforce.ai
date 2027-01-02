import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CANVAS_APP, PHP_APP, PYTHON_APP } from './blueprintFixtures';
import type { RunContext, RunFiles } from './runTarget';

vi.mock('./previewState', () => ({
  openPreviewState: async () => ({ checkpoint: async () => undefined, close: async () => undefined }),
}));

/** The page's one runtime, faked at the package boundary so the REAL lease runs. */
const runtime = vi.hoisted(() => ({
  files: new Map<string, string>(),
  scripts: [] as string[][],
}));
vi.mock('@seanhogg/builderforce-webcontainers', async (importOriginal) => {
  const real = await importOriginal<typeof import('@seanhogg/builderforce-webcontainers')>();
  return {
    // The real VirtualFileSystem: the start judges the loaded files on one before booting anything.
    VirtualFileSystem: real.VirtualFileSystem,
    // The real origin template and key: the boot builds the per-application `previewOrigin` from them.
    previewOriginTemplate: real.previewOriginTemplate,
    previewOriginKey: real.previewOriginKey,
    startPreviewRuntime: async () => ({
      fs: { list: () => [...runtime.files.keys()], rm: (p: string) => runtime.files.delete(p), writeFile: () => undefined, readText: (p: string) => runtime.files.get(p) },
      writeTree: (tree: Record<string, string>) => { for (const [p, c] of Object.entries(tree)) runtime.files.set(`/${p}`, c); },
      setPreviewScripts: (scripts: string[]) => { runtime.scripts.push(scripts); },
      onError: () => () => undefined,
      onPreviewConsole: () => () => undefined,
      onCspViolation: () => () => undefined,
      listProcesses: () => [],
      registerIngress: () => () => undefined,
      portPolicy: { register: () => () => undefined },
      killApplication: () => undefined,
      security: () => ({ report: () => undefined }),
    }),
  };
});

interface FakeApp { dispose: ReturnType<typeof vi.fn>; start: ReturnType<typeof vi.fn> }
const apps = vi.hoisted(() => [] as FakeApp[]);
/** The providers each application was started with, by id. */
const providerIds = vi.hoisted(() => [] as string[][]);
vi.mock('@seanhogg/builderforce-webcontainers/app', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@seanhogg/builderforce-webcontainers/app')>()),
  createNodeProvider: () => ({ id: 'node' }),
  createPgliteProvider: () => ({ id: 'pglite' }),
  createValkeyProvider: () => ({ id: 'valkey' }),
  startApplicationRuntime: (_spec: unknown, options: { runtime: { portPolicy: unknown }; providers: Array<{ id: string }> }) => {
    // The application runs on the page's one preview runtime (its port policy and processes).
    if (!options.runtime?.portPolicy) throw new Error('startApplicationRuntime needs the preview runtime');
    providerIds.push(options.providers.map((provider) => provider.id));
    const app = {
      start: vi.fn(async () => undefined),
      dispose: vi.fn(async () => undefined),
      listServices: () => [{ id: 'web', type: 'application', runtime: 'node', role: 'frontend', state: 'running', port: 5173, url: 'https://p/web', restarts: 0 }],
      getUrl: () => 'https://p/web',
      logs: () => new ReadableStream(),
      restart: vi.fn(async () => undefined),
      onStateChange: () => () => undefined,
      onError: () => () => undefined,
    };
    apps.push(app);
    return app;
  },
}));

const { startInBrowser, RUN_TARGET_OWNER } = await import('./browserRunTarget');
const { startRun } = await import('./runTargetRegistry');
const { bootSharedPreviewRuntime, sharedPreviewRuntimeOwner } = await import('@/lib/browserRuntime/previewRuntime');
const { PREVIEW_CAPTURE_SCRIPT } = await import('@/lib/previewCapture/captureScript');

const FILES: RunFiles = { files: { 'package.json': '{}', 'web/index.html': '<div/>' }, unreadable: [] };
const context = (loadFiles: () => Promise<RunFiles> = async () => FILES): RunContext => ({ projectId: '7', loadFiles });

beforeEach(() => { apps.length = 0; runtime.scripts.length = 0; });

describe('startInBrowser', () => {
  it.each([
    ['angular', false, []],
    ['angular-node', false, ['api']],
    ['angular', true, ['install-web']],
    ['react-vite', false, ['install-web']],
  ] as const)('starts %s with the required web dependencies (custom install %s)', async (kit, custom, expected) => {
    const { composeKit } = await import('@builderforce/ide-templates/kits');
    const { files } = composeKit(kit);
    if (custom) {
      const pkg = JSON.parse(files['web/package.json']!);
      pkg.scripts.postinstall = 'node generate.js';
      files['web/package.json'] = JSON.stringify(pkg);
    }
    const start = vi.spyOn(await import('@seanhogg/builderforce-webcontainers/app'), 'startApplicationRuntime');
    try {
      const started = await startInBrowser(CANVAS_APP, context(async () => ({ files, unreadable: [] })));
      expect(started.ok).toBe(true);
      if (started.ok) await started.session.stop();
      const services = start.mock.calls[0]![0].services;
      expect(services.find(s => s.id === 'web')?.dependsOn).toEqual(expected);
      expect(services.some(s => s.id === 'install-web')).toBe(expected.some(id => id === 'install-web'));
      expect(files['.builderforce/builderforce.json']).toContain('install-web');
    } finally {
      start.mockRestore();
    }
  });

  it('admits the manifest Redis queue and registers its Valkey provider', async () => {
    const files = {
      'builderforce.json': JSON.stringify({
        version: 1,
        resources: { cache: { type: 'redis' }, tasks: { type: 'queue', engine: 'redis', on: 'cache' } },
        services: { api: { runtime: 'node', command: 'node worker.js', uses: ['tasks'] } },
      }),
      'worker.js': '',
    };
    const app = await import('@seanhogg/builderforce-webcontainers/app');
    const start = vi.spyOn(app, 'startApplicationRuntime');
    try {
      const result = await startInBrowser(null, context(async () => ({ files, unreadable: [] })));
      expect(result.ok).toBe(true);
      expect(start).toHaveBeenCalledWith(expect.objectContaining({ services: expect.arrayContaining([
        expect.objectContaining({ id: 'cache', runtime: 'valkey', database: expect.objectContaining({ engine: 'redis', persistent: true }) }),
        expect.objectContaining({ id: 'api', dependsOn: expect.arrayContaining(['cache']) }),
      ]) }), expect.objectContaining({ providers: expect.arrayContaining([expect.objectContaining({ id: 'valkey' })]) }));
      if (result.ok) await result.session.stop();
    } finally {
      start.mockRestore();
    }
  });

  it('regression: a launch with agents hands the workforce host awaitGrantAcceptance: true', async () => {
    const files = {
      ...FILES.files,
      'builderforce.json': JSON.stringify({
        version: 1,
        resources: { brain: { type: 'ai', models: ['acme/model'] } },
        agents: { executive: { role: 'supervisor', tools: [] } },
        capabilities: { agents: {}, workforce: { executive: 'executive' } },
        services: { local: { runtime: 'node', command: 'node server.js', port: 4300 } },
      }),
      'server.js': '',
    };
    const started = await startInBrowser(CANVAS_APP, context(async () => ({ files, unreadable: [] })));
    expect(started.ok).toBe(true);
    if (!started.ok) return;
    try {
      expect(started.session.workforceHost).toBeTypeOf('function');
      await expect(started.session.workforceHost!()).resolves.toMatchObject({ awaitGrantAcceptance: true });
    } finally {
      await started.session.stop();
    }
  });

  it('starts the application detected from the canonical v1 workspace manifest', async () => {
    const app = await import('@seanhogg/builderforce-webcontainers/app');
    const startRuntime = vi.spyOn(app, 'startApplicationRuntime');
    const files = {
      ...FILES.files,
      '.builderforce/builderforce.json': JSON.stringify({
        version: 1,
        capabilities: { state: { source: 'snapshot' } },
        services: { local: { runtime: 'node', command: 'node server.js', port: 4300 } },
      }),
      'builderforce.json': '{"version":2}',
      'server.js': '',
    };
    try {
      const started = await startInBrowser(CANVAS_APP, context(async () => ({ files, unreadable: [] })));
      expect(started.ok).toBe(true);
      if (started.ok) await started.session.stop();
      expect(startRuntime).toHaveBeenCalledWith(expect.objectContaining({
        services: [expect.objectContaining({ id: 'local', port: 4300 })],
      }), expect.anything());
    } finally {
      startRuntime.mockRestore();
    }
  });

  it('rejects unsupported manifest capabilities before starting services or replacing the lease', async () => {
    const existing = await startInBrowser(CANVAS_APP, context());
    expect(existing.ok).toBe(true);
    try {
      const files = { 'builderforce.json': '{"version":1,"capabilities":{"unrecognized":{}}}' };
      const outcome = await startInBrowser(CANVAS_APP, context(async () => ({ files, unreadable: [] })));
      expect(outcome).toEqual({ ok: false, code: 'invalidSpec', detail: expect.stringContaining('capabilities.unrecognized') });
      expect(apps).toHaveLength(1);
      expect(apps[0]!.dispose).not.toHaveBeenCalled();
    } finally {
      if (existing.ok) await existing.session.stop();
    }
  });

  it('keeps the stored blueprint for a versionless manifest', async () => {
    const files = { ...FILES.files, 'builderforce.json': '{"services":[]}' };
    const started = await startInBrowser(CANVAS_APP, context(async () => ({ files, unreadable: [] })));
    expect(started.ok).toBe(true);
    if (started.ok) await started.session.stop();
  });

  it('keeps the stored services when the v1 manifest only configures a capability', async () => {
    const files = { 'builderforce.json': '{"version":1,"capabilities":{"state":{"source":"snapshot"}}}' };
    const started = await startInBrowser(CANVAS_APP, context(async () => ({ files, unreadable: [] })));
    expect(started.ok).toBe(true);
    if (started.ok) await started.session.stop();
  });

  it.each(['project preview', 'direct browser start'])('starts the effective service graph and ingress from %s', async (entryPoint) => {
    const app = await import('@seanhogg/builderforce-webcontainers/app');
    const startRuntime = vi.spyOn(app, 'startApplicationRuntime');
    const manifest = {
      version: 1,
      services: {
        web: { runtime: 'node', role: 'frontend', command: 'node web.js', port: 4300 },
        api: { runtime: 'node', command: 'node api.js', port: 4301, uses: ['db'] },
      },
      resources: { db: { type: 'postgres' } },
      ingress: { routes: [{ path: '/', service: 'web' }, { path: '/api', service: 'api' }] },
      environments: {
        production: { target: 'cloudflare', tier: 'production' },
        preview: { target: 'browser', tier: 'non-production', overrides: { services: { api: { command: 'node preview.js' } } } },
      },
    };
    const files = { ...FILES.files, 'builderforce.json': JSON.stringify(manifest) };
    try {
      const runContext = context(async () => ({ files, unreadable: [] }));
      const started = entryPoint === 'project preview'
        ? await startRun(null, runContext, { requested: true })
        : await startInBrowser(null, runContext);
      if (started.ok) await started.session.stop();
      expect(started.ok).toBe(true);
      expect(startRuntime).toHaveBeenCalledWith(expect.objectContaining({
        projectId: '7',
        services: expect.arrayContaining([
          expect.objectContaining({ id: 'db', runtime: 'pglite' }),
          expect.objectContaining({ id: 'api', command: 'node', args: ['preview.js'], dependsOn: ['db'] }),
          expect.objectContaining({ id: 'web', role: 'frontend' }),
        ]),
        ingress: { routes: [{ path: '/', serviceId: 'web' }, { path: '/api', serviceId: 'api' }] },
      }), expect.anything());
    } finally {
      startRuntime.mockRestore();
    }
  });

  it.each([
    ['a cloud-only environment', { environments: { production: { target: 'cloudflare', tier: 'production' } } }, 'invalidSpec', 'environments'],
    ['an invalid ingress route', { ingress: { routes: [{ path: '/api', service: 'missing' }] } }, 'invalidSpec', 'ingress'],
    ['an always-on scheduled job', { jobs: { nightly: { availability: 'always-on', schedule: '0 3 * * *', run: { service: 'web', command: 'node job.js' } } } }, 'serviceDeclined', 'nightly'],
    ['egress outside the grant', { egress: ['https://esm.sh', 'https://other.example'] }, 'invalidSpec', 'egress.1'],
    ['a host proxy', { ingress: { routes: [], proxies: [{ path: '/api', target: 'http://localhost:4000' }] } }, 'invalidSpec', 'ingress.proxies'],
    ['environment egress outside the grant', { environments: { dev: { target: 'browser', tier: 'non-production', overrides: { egress: ['*'] } } } }, 'invalidSpec', 'environments.dev.overrides.egress.0'],
    ['an unsupported native queue', { resources: { external: { type: 'queue', engine: 'native' } } }, 'serviceDeclined', 'external'],
  ])('declines %s before replacing a working browser run', async (_name, fields, code, detail) => {
    const existing = await startInBrowser(CANVAS_APP, context());
    expect(existing.ok).toBe(true);
    const files = { 'builderforce.json': JSON.stringify({
      version: 1, services: { web: { runtime: 'node', command: 'node web.js', port: 4300 } }, ...fields,
    }) };
    try {
      const outcome = await startInBrowser(CANVAS_APP, context(async () => ({ files, unreadable: [] })));
      expect(outcome).toMatchObject({ ok: false, code, detail: expect.stringContaining(detail) });
      expect(apps).toHaveLength(1);
      expect(apps[0]!.dispose).not.toHaveBeenCalled();
    } finally {
      if (existing.ok) await existing.session.stop();
    }
  });

  it('mounts the files, installs the capture script, holds the lease and starts the app', async () => {
    const started = await startInBrowser(CANVAS_APP, context());
    expect(started.ok).toBe(true);
    expect(apps).toHaveLength(1);
    expect(apps[0]!.start).toHaveBeenCalled();
    expect(runtime.files.get('/web/index.html')).toBe('<div/>');
    expect(runtime.scripts.at(-1)).toEqual([PREVIEW_CAPTURE_SCRIPT]);
    expect(sharedPreviewRuntimeOwner()).toBe(RUN_TARGET_OWNER);
    if (started.ok) await started.session.stop();
    expect(apps[0]!.dispose).toHaveBeenCalled();
    expect(sharedPreviewRuntimeOwner()).toBeNull();
    // The capture script leaves the preview pages with the run.
    expect(runtime.scripts.at(-1)).toEqual([]);
  });

  it('regression: reports the runtime boot (relay host) and the mounted file count as stages before the services start', async () => {
    const stages: unknown[] = [];
    const started = await startInBrowser(CANVAS_APP, { ...context(), progress: { stage: (event) => stages.push(event), output: () => undefined } });
    expect(started.ok).toBe(true);
    expect(stages).toEqual([
      { stage: 'preparing', what: 'runtime', host: expect.stringMatching(/\S/) },
      { stage: 'preparing', what: 'mounted', count: Object.keys(FILES.files).length },
    ]);
    if (started.ok) await started.session.stop();
  });

  it('disposes the previous application before starting the next', async () => {
    await startInBrowser(CANVAS_APP, context());
    const second = await startInBrowser(CANVAS_APP, context());
    expect(apps).toHaveLength(2);
    expect(apps[0]!.dispose).toHaveBeenCalled();
    expect(apps[1]!.dispose).not.toHaveBeenCalled();
    if (second.ok) await second.session.stop();
  });

  it('serialises concurrent starts: the older one is superseded and starts nothing', async () => {
    const [first, second] = await Promise.all([startInBrowser(CANVAS_APP, context()), startInBrowser(CANVAS_APP, context())]);
    expect(first).toEqual({ ok: false, code: 'superseded' });
    expect(second.ok).toBe(true);
    expect(apps).toHaveLength(1);
    if (second.ok) await second.session.stop();
  });

  it('gives up a start superseded while its files were loading', async () => {
    let release: ((files: RunFiles) => void) | undefined;
    const slow = startInBrowser(CANVAS_APP, context(() => new Promise((resolve) => { release = resolve; })));
    const fast = startInBrowser(CANVAS_APP, context());
    await vi.waitFor(() => expect(release).toBeDefined());
    release!(FILES);
    expect(await slow).toEqual({ ok: false, code: 'superseded' });
    const winner = await fast;
    expect(winner.ok).toBe(true);
    expect(apps).toHaveLength(1);
    if (winner.ok) await winner.session.stop();
  });

  it('hands the runtime over when the workspace takes the lease: the app is disposed and reads stopped', async () => {
    const started = await startInBrowser(CANVAS_APP, context());
    if (!started.ok) throw new Error('expected a session');
    const changed = vi.fn();
    started.session.onState(changed);
    await bootSharedPreviewRuntime(); // the editor's workspace
    expect(apps[0]!.dispose).toHaveBeenCalled();
    expect(changed).toHaveBeenCalled();
    expect(started.session.services().every((s) => s.state === 'stopped')).toBe(true);
    expect(sharedPreviewRuntimeOwner()).toBe('workspace');
    expect(runtime.scripts.at(-1)).toEqual([]);
  });

  it('regression: a start whose runtime is taken before its services are up gives up, and leaves the runtime to who has it', async () => {
    let claimed: Promise<unknown> | undefined;
    // The mount is the last thing before the services: the workspace asks for the runtime right then.
    const progress = { stage: (event: { what?: string }) => { if (event.what === 'mounted') claimed = bootSharedPreviewRuntime(); }, output: () => undefined };
    expect(await startInBrowser(CANVAS_APP, { ...context(), progress } as RunContext)).toEqual({ ok: false, code: 'superseded' });
    await claimed;
    expect(apps.every((app) => app.start.mock.calls.length === 0 && app.dispose.mock.calls.length > 0)).toBe(true);
    expect(sharedPreviewRuntimeOwner()).toBe('workspace');
  });

  it('refuses a partial tree, naming the files it could not read', async () => {
    const out = await startInBrowser(CANVAS_APP, context(async () => ({ files: { 'package.json': '{}' }, unreadable: ['a.ts', 'b.ts'] })));
    expect(out).toEqual({ ok: false, code: 'noFiles', detail: 'a.ts, b.ts' });
    expect(apps).toHaveLength(0);
  });

  it('declines without touching the runtime when the browser cannot run the blueprint', async () => {
    expect(await startInBrowser(null, context())).toEqual({ ok: false, code: 'noBlueprint' });
    expect(apps).toHaveLength(0);
  });

  it.each<{ name: string; app: typeof PYTHON_APP; files: RunFiles['files'] }>([
    { name: 'Python', app: PYTHON_APP, files: { 'api/requirements.txt': 'fastapi\n', 'api/main.py': 'app = None\n', 'web/index.html': '<div/>' } },
    { name: 'PHP', app: PHP_APP, files: { 'api/composer.json': '{"require":{"slim/slim":"^4.0"}}', 'api/public/index.php': '<?php' } },
  ])('starts a $name app with the python, php, dotnet, rust and mobile web providers beside node and pglite', async ({ app, files }) => {
    providerIds.length = 0;
    const started = await startInBrowser(app, context(async () => ({ files, unreadable: [] })));
    expect(started.ok).toBe(true);
    expect(providerIds.at(-1)).toEqual(['node', 'pglite', 'valkey', 'python', 'php', 'dotnet', 'rust', 'expo', 'capacitor']);
    if (started.ok) await started.session.stop();
  });

  it.each<{ name: string; app: typeof PYTHON_APP; files: RunFiles['files']; named: RegExp }>([
    { name: 'a native-only Python package', app: PYTHON_APP, files: { 'api/requirements.txt': 'psycopg2\n' }, named: /psycopg2/ },
    { name: 'a PHP extension php-wasm lacks', app: PHP_APP, files: { 'api/composer.json': '{"require":{"ext-redis":"*"}}' }, named: /redis/ },
  ])('declines $name once the files show it, starting nothing and giving the runtime back', async ({ app, files, named }) => {
    const out = await startInBrowser(app, context(async () => ({ files, unreadable: [] })));
    expect(out).toMatchObject({ ok: false, code: 'serviceDeclined' });
    if (!out.ok) expect(out.detail).toMatch(named);
    expect(apps).toHaveLength(0);
    expect(sharedPreviewRuntimeOwner()).toBeNull();
  });

  const DECLINED: RunFiles = { files: { 'api/requirements.txt': 'psycopg2\n', 'api/main.py': 'app = None\n' }, unreadable: [] };

  it('judges the files before touching anything: a declined start keeps the current run, its lease and the runtime files', async () => {
    const first = await startInBrowser(CANVAS_APP, context());
    expect(first.ok).toBe(true);
    const mounted = new Map(runtime.files);
    const out = await startInBrowser(PYTHON_APP, context(async () => DECLINED));
    expect(out).toMatchObject({ ok: false, code: 'serviceDeclined' });
    expect(apps).toHaveLength(1);
    expect(apps[0]!.dispose).not.toHaveBeenCalled();
    expect(sharedPreviewRuntimeOwner()).toBe(RUN_TARGET_OWNER);
    expect(runtime.files).toEqual(mounted);
    if (first.ok) await first.session.stop();
  });

  it('releases the page lease and capture script on a provider construction failure', async () => {
    const app = await import('@seanhogg/builderforce-webcontainers/app');
    const fail = vi.spyOn(app, 'startApplicationRuntime').mockImplementationOnce(() => { throw new Error('provider boot failure'); });
    try {
      await expect(startInBrowser(CANVAS_APP, context())).rejects.toThrow('provider boot failure');
      expect(sharedPreviewRuntimeOwner()).toBeNull();
      expect(runtime.scripts.at(-1)).toEqual([]);
    } finally { fail.mockRestore(); }
  });

  it('a declined start never takes the runtime from the workspace', async () => {
    await bootSharedPreviewRuntime(); // the editor's workspace
    const mounted = new Map(runtime.files);
    const out = await startInBrowser(PYTHON_APP, context(async () => DECLINED));
    expect(out).toMatchObject({ ok: false, code: 'serviceDeclined' });
    expect(sharedPreviewRuntimeOwner()).toBe('workspace');
    expect(runtime.files).toEqual(mounted);
    expect(apps).toHaveLength(0);
  });
});
