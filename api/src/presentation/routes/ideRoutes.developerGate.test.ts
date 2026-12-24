/**
 * Every mutating `/api/ide` route that writes tenant state needs DEVELOPER (final review M2): a viewer
 * could import a dataset, generate one through the gateway, append training logs, overwrite an agent's
 * Mamba state, replace its knowledge, or drive the repo bridge. Publishing and packaging a project's
 * build take the project-FILE write gate instead (developer, or an editor of a canvas linked to the
 * project — `projectWriteAuthority`), because a canvas publishes the project its Builder object is bound to.
 *
 * "Passes the gate" = the request reaches the next step (a stubbed ownership lookup → 404, a body
 * parse → 400, a stubbed core → its status), never the 403.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const TENANT = 77;
const caller = vi.hoisted(() => ({ role: 'developer' }));

/** A db whose only query (publish's project read) answers the caller's own project. */
const fakeDb = vi.hoisted(() => {
  const chain: Record<string, unknown> = {};
  for (const m of ['select', 'from', 'where']) chain[m] = () => chain;
  chain.limit = async () => [{ tenantId: 77, name: 'site' }];
  return chain;
});

vi.mock('../middleware/authMiddleware', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../middleware/authMiddleware')>()),
  authMiddleware: async (c: any, next: any) => {
    c.set('tenantId', TENANT);
    c.set('userId', 'user-abc');
    c.set('role', caller.role);
    c.set('db', fakeDb);
    await next();
  },
}));

const ownership = vi.hoisted(() => ({
  projectInTenant: vi.fn(async () => false),
  loadProjectInTenant: vi.fn(async () => ({ name: 'site' })),
}));
vi.mock('../../application/project/projectOwnership', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../application/project/projectOwnership')>()),
  projectInTenant: ownership.projectInTenant,
  loadProjectInTenant: ownership.loadProjectInTenant,
}));

// The real rule's first branch (developer+ may write); the canvas-editor branch is projectWriteAuthority's own test.
const writeAuthority = vi.hoisted(() => ({ mayWriteProjectFiles: vi.fn(async (_db: unknown, _t: number, _u: unknown, role: unknown) => role === 'developer') }));
vi.mock('../../application/ide/projectWriteAuthority', () => ({ mayWriteProjectFiles: writeAuthority.mayWriteProjectFiles }));

const publishing = vi.hoisted(() => ({ publishStaticSite: vi.fn(async () => ({ ok: false, error: 'stub', status: 409 })) }));
vi.mock('../../application/ide/publishStaticSite', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../application/ide/publishStaticSite')>()),
  publishStaticSite: publishing.publishStaticSite,
}));

const agents = vi.hoisted(() => ({ ownedAgentProjectId: vi.fn(async () => null), readAgentModelSource: vi.fn(async () => null) }));
vi.mock('../../application/agent/ideAgentRegistry', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../application/agent/ideAgentRegistry')>()),
  ownedAgentProjectId: agents.ownedAgentProjectId,
}));
vi.mock('../../application/agent/agentModelSource', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../application/agent/agentModelSource')>()),
  readAgentModelSource: agents.readAgentModelSource,
}));

const { createIdeRoutes } = await import('./ideRoutes');
const { errorHandler } = await import('../middleware/errorHandler');

function send(method: string, path: string, body?: BodyInit, headers: Record<string, string> = { 'content-type': 'application/json' }) {
  const router = createIdeRoutes();
  router.onError(errorHandler as never);
  return router.request(path, { method, headers, body }, { UPLOADS: {} } as never, { waitUntil: () => {}, passThroughOnException: () => {} } as never);
}

beforeEach(() => {
  caller.role = 'developer';
  for (const fn of [...Object.values(ownership), ...Object.values(agents), writeAuthority.mayWriteProjectFiles, publishing.publishStaticSite]) fn.mockClear();
});

/** [method, path, body] — every route the gate was added to that requireRole guards. */
const ROLE_GATED: Array<[string, string, string]> = [
  ['POST', '/projects/42/import', JSON.stringify({ repoId: 'r' })],
  ['POST', '/projects/42/commit', JSON.stringify({ repoId: 'r', message: 'm' })],
  ['POST', '/projects/42/create-repo', JSON.stringify({ provider: 'github', name: 'n' })],
  ['POST', '/projects/42/enable-deploys', JSON.stringify({})],
  ['POST', '/datasets/import', JSON.stringify({})],
  ['POST', '/datasets/generate', JSON.stringify({})],
  ['POST', '/training/job-1/logs', JSON.stringify({})],
  ['PUT', '/agents/agent-1/mamba-state', JSON.stringify({})],
  ['POST', '/agents/agent-1/ingest', JSON.stringify({ text: 'doc' })],
];

describe('mutating /api/ide routes need DEVELOPER (M2)', () => {
  it.each(ROLE_GATED)('regression: a viewer is refused 403 on %s %s, before any lookup', async (method, path, body) => {
    caller.role = 'viewer';
    const res = await send(method, path, body);
    expect(res.status).toBe(403);
    expect(JSON.stringify(await res.json())).toMatch(/developer/i);
    expect(ownership.projectInTenant).not.toHaveBeenCalled();
    expect(agents.ownedAgentProjectId).not.toHaveBeenCalled();
    expect(agents.readAgentModelSource).not.toHaveBeenCalled();
  });

  it.each(ROLE_GATED)('regression: a developer passes the gate on %s %s', async (method, path, body) => {
    const res = await send(method, path, body);
    expect(res.status).not.toBe(403);
  });

  it('regression: a developer reaching the agent routes gets the owner lookup (404 for an unknown agent)', async () => {
    expect((await send('POST', '/agents/agent-1/ingest', JSON.stringify({ text: 'doc' }))).status).toBe(404);
    expect(agents.ownedAgentProjectId).toHaveBeenCalled();
    expect((await send('PUT', '/agents/agent-1/mamba-state', JSON.stringify({}))).status).toBe(404);
    expect(agents.readAgentModelSource).toHaveBeenCalled();
  });
});

describe('publish and package take the project-file write gate (M2)', () => {
  const form = (fields: Record<string, string>) => {
    const f = new FormData();
    for (const [k, v] of Object.entries(fields)) f.append(k, v);
    return f;
  };

  it('regression: a viewer with no canvas edit access is refused 403 on publish, and nothing is published', async () => {
    caller.role = 'viewer';
    const res = await send('POST', '/projects/42/publish', form({ subdomain: 's' }), {});
    expect(res.status).toBe(403);
    expect((await res.json() as { error: string }).error).toMatch(/requires the developer role/);
    expect(publishing.publishStaticSite).not.toHaveBeenCalled();
  });

  it('regression: a developer passes the publish gate (reaching the publish core)', async () => {
    const res = await send('POST', '/projects/42/publish', form({ subdomain: 's' }), {});
    expect(res.status).toBe(409);
    expect(publishing.publishStaticSite).toHaveBeenCalled();
  });

  it('regression: a viewer with no canvas edit access is refused 403 on package', async () => {
    caller.role = 'viewer';
    const res = await send('POST', '/projects/42/package', form({ target: 'nope' }), {});
    expect(res.status).toBe(403);
    expect(writeAuthority.mayWriteProjectFiles).toHaveBeenCalledWith(fakeDb, TENANT, 'user-abc', 'viewer', 42);
  });

  it('regression: a developer passes the package gate (reaching target validation)', async () => {
    const res = await send('POST', '/projects/42/package', form({ target: 'nope' }), {});
    expect(res.status).toBe(422);
  });
});
