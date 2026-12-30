/**
 * The project-file tools, replayed through the REAL file routes at their real mount.
 *
 * The tools spelled their path `/api/projects/:id/files`, which nothing serves, so every call was a 404
 * and `app_manifest.add_agent` reported "no app manifest" for projects that had one. Asserting the path
 * the tool builds against a string would have pinned the bug; here the route has to answer.
 */
import { Hono } from 'hono';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const TENANT = 77;
const PROJECT = 42;
const state = vi.hoisted(() => ({ owned: true }));

vi.mock('../middleware/authMiddleware', () => ({
  authMiddleware: async (c: any, next: any) => {
    c.set('tenantId', TENANT);
    c.set('userId', 'user-abc');
    c.set('role', 'developer');
    await next();
  },
  requireRole: () => async (_c: any, next: any) => next(),
}));
vi.mock('../../infrastructure/database/connection', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../infrastructure/database/connection')>()),
  buildDatabase: () => ({}),
}));
vi.mock('../../application/project/projectOwnership', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../application/project/projectOwnership')>()),
  projectInTenant: async () => state.owned,
}));
vi.mock('../../application/ide/projectWriteAuthority', () => ({ mayWriteProjectFiles: async () => true }));
vi.mock('../../application/backend', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../application/backend')>()),
  onCanvasWrite: async () => undefined,
}));

const { createIdeRoutes } = await import('./ideRoutes');
const { PLATFORM_TOOLS } = await import('../../application/llm/builtin/platformTools');
const { PROJECT_MANIFEST_FILES, PROJECT_TEXT_FILES } = await import('../../application/llm/appManifestToolCatalog');
const { projectFileRoute, projectFilesRoute } = await import('../../application/llm/projectFileRoute');
type Ctx = import('../../application/llm/builtinToolContext').BuiltinCtx;

const app = new Hono();
app.route('/api/ide', createIdeRoutes() as never);

let files: Map<string, string>;
let ctx: Ctx;
const key = (path: string) => `ide/projects/${PROJECT}/${path}`;
const run = (name: string, args: Record<string, unknown>) =>
  PLATFORM_TOOLS.find((tool) => tool.tool === name)!.run(ctx, { projectId: PROJECT, ...args });

beforeEach(() => {
  state.owned = true;
  files = new Map();
  const bucket = {
    get: async (k: string) => (files.has(k) ? { text: async () => files.get(k)!, body: files.get(k)!, size: files.get(k)!.length } : null),
    put: async (k: string, value: string) => { files.set(k, value); },
    delete: async (k: string) => { files.delete(k); },
    list: async ({ prefix }: { prefix: string }) => ({
      objects: [...files].filter(([k]) => k.startsWith(prefix)).map(([k, v]) => ({ key: k, size: v.length })),
    }),
  };
  const env = { UPLOADS: bucket, JWT_SECRET: 'test-secret' };
  ctx = {
    db: {}, tenantId: TENANT, projects: {}, tasks: {}, env,
    replay: async (req: Request) => app.request(req, undefined, env),
  } as unknown as Ctx;
});

describe('project_files tools over the mounted routes', () => {
  it('regression: every verb the tools replay is a route that exists', () => {
    const mounted = new Set(app.routes.map((route) => `${route.method} ${route.path}`));
    expect(mounted).toContain(`GET ${projectFilesRoute(':projectId')}`);
    for (const method of ['GET', 'PUT', 'DELETE']) {
      expect(mounted).toContain(`${method} ${projectFileRoute(':projectId', '*')}`);
    }
  });

  it('regression: save then read round-trips a nested path', async () => {
    await run('project_files.save', { path: 'docs/my notes.md', content: 'hello' });
    expect(files.get(key('docs/my notes.md'))).toBe('hello');
    expect(await run('project_files.read', { path: 'docs/my notes.md' })).toBe('hello');
  });

  it('a plain read of an absent file still fails as a 404', async () => {
    await expect(run('project_files.read', { path: 'nope.md' })).rejects.toMatchObject({ status: 404 });
  });

  it('regression: an optional read answers absence instead of failing', async () => {
    expect(await run('project_files.read', { path: 'builderforce.json', optional: true })).toEqual({ found: false, path: 'builderforce.json' });
    files.set(key('notes.md'), 'hi');
    expect(await run('project_files.read', { path: 'notes.md', optional: true })).toEqual({ found: true, path: 'notes.md', content: 'hi' });
  });

  it('an optional read does not pass off a missing project as a missing file', async () => {
    state.owned = false;
    await expect(run('project_files.read', { path: 'builderforce.json', optional: true })).rejects.toMatchObject({ status: 404 });
  });
});

describe('project file paths', () => {
  const REFUSED = ['..', '../43/files/a.md', 'docs/../../x', '.', './a.md', 'docs//a.md', '/a.md', 'docs/', '..\\a.md', ''];
  const TOOLS = [
    ['project_files.read', {}],
    ['project_files.read', { optional: true }],
    ['project_files.save', { content: 'x' }],
    ['project_files.delete', {}],
  ] as const;
  const CASES = TOOLS.flatMap(([tool, extra]) => REFUSED.map((path) => [tool, { ...extra, path }] as const));

  let replayed: string[];
  beforeEach(() => {
    replayed = [];
    const inner = ctx.replay!;
    ctx.replay = async (req, env, executionCtx) => {
      replayed.push(new URL(req.url).pathname);
      return inner(req, env, executionCtx);
    };
  });

  it.each(CASES)('regression: %s refuses a path outside the project: %j', async (tool, args) => {
    files.set(key('a.md'), 'kept');
    await expect((async () => run(tool, args))()).rejects.toMatchObject({ status: 400, body: { error: expect.any(String) } });
    expect(replayed).toEqual([]);
    expect([...files]).toEqual([[key('a.md'), 'kept']]);
  });

  it('keeps an already-encoded name as a literal name inside the project', async () => {
    await run('project_files.save', { path: '%2e%2e/a.md', content: 'x' });
    expect([...files.keys()]).toEqual([key('%2e%2e/a.md')]);
    expect(await run('project_files.read', { path: '%2e%2e/a.md' })).toBe('x');
    await run('project_files.delete', { path: '%2e%2e/a.md' });
    expect(files.has(key('%2e%2e/a.md'))).toBe(false);
  });

  it.each(['..', '42/..', '%2e%2e'])('refuses a project id that is not an id: %j', async (projectId) => {
    for (const [tool, extra] of TOOLS) {
      await expect((async () => run(tool, { ...extra, projectId, path: 'a.md' }))()).rejects.toThrow('projectId must be a server id');
    }
    expect(replayed).toEqual([]);
  });

  it('regression: the project text store refuses the same paths', async () => {
    await expect(PROJECT_TEXT_FILES.read(ctx, PROJECT, '../a.md')).rejects.toMatchObject({ status: 400 });
    await expect(PROJECT_TEXT_FILES.write(ctx, PROJECT, '../a.md', 'x')).rejects.toMatchObject({ status: 400 });
    expect(replayed).toEqual([]);
  });
});

describe('project file content', () => {
  const PACKAGE_JSON = '{\n    "name": "app",\n    "version": "1.0.0"\n}\n';

  it.each([
    ['package.json', PACKAGE_JSON],
    ['count.txt', '123'],
    ['empty.md', ''],
  ])('regression: every reader returns the exact text of %s', async (path, text) => {
    files.set(key(path), text);
    expect(await run('project_files.read', { path })).toBe(text);
    expect(await run('project_files.read', { path, optional: true })).toEqual({ found: true, path, content: text });
    expect(await PROJECT_TEXT_FILES.read(ctx, PROJECT, path)).toBe(text);
  });

  it.each([[{ name: 'app' }], [['a']], [123], [true]])('regression: refuses content that is not text: %j', async (content) => {
    files.set(key('notes.md'), 'kept');
    const refusal = { status: 400, body: { error: expect.stringContaining("content must be the file's exact text") } };
    await expect(run('project_files.save', { path: 'notes.md', content })).rejects.toMatchObject(refusal);
    await expect(PROJECT_TEXT_FILES.write(ctx, PROJECT, 'notes.md', content as never)).rejects.toMatchObject(refusal);
    expect(files.get(key('notes.md'))).toBe('kept');
  });

  it.each([[{ content: '' }], [{}], [{ content: null }]])('writes an empty file for empty or missing content: %j', async (args) => {
    await run('project_files.save', { path: 'notes.md', ...args });
    expect(files.get(key('notes.md'))).toBe('');
  });

  it('an absent file still surfaces the route error', async () => {
    await expect(run('project_files.read', { path: 'package.json' })).rejects.toMatchObject({ status: 404, body: { error: 'File not found' } });
    expect(await PROJECT_TEXT_FILES.read(ctx, PROJECT, 'package.json')).toBeUndefined();
  });
});

describe('the app manifest store over the mounted routes', () => {
  it('regression: finds the manifest the project has, and null when it has none', async () => {
    expect(await PROJECT_MANIFEST_FILES.read(ctx, PROJECT)).toBeNull();
    await PROJECT_MANIFEST_FILES.write(ctx, PROJECT, '{"version":1}');
    const stored = await PROJECT_MANIFEST_FILES.read(ctx, PROJECT);
    expect(JSON.parse(stored!.text)).toEqual({ version: 1 });
  });

  it('reads an empty file as empty text, not as the word null', async () => {
    files.set(key('agents/brief.md'), '');
    expect(await PROJECT_TEXT_FILES.read(ctx, PROJECT, 'agents/brief.md')).toBe('');
  });
});
