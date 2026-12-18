import { describe, it, expect, vi, beforeEach } from 'vitest';

const hasFeature = vi.hoisted(() => vi.fn(async () => true));
vi.mock('../tenant/featureEntitlements', () => ({ tenantHasFeature: hasFeature }));
/** The execution → project resolution and the published read, so a test states which project is published. */
const pub = vi.hoisted(() => ({ ref: vi.fn(), published: vi.fn() }));
vi.mock('./previewPublished', async (orig) => ({
  ...(await orig<typeof import('./previewPublished')>()),
  previewExecutionRef: pub.ref,
  executionProjectPublished: pub.published,
}));

import {
  buildPreviewDevServerStep,
  capacityMessage,
  previewStepForRun,
  handlePreviewOp,
  mintPreviewForExecution,
  mintPreviewForProject,
  resolvePreviewRunState,
  PREVIEW_PORT,
  PREVIEW_PUBLIC_ORIGIN,
} from './previewDevServer';
import { PREVIEW_TENANT_CONCURRENCY_CAP } from './previewSessions';
import { PREVIEW_UNPUBLISHED_MESSAGE } from './previewPublished';
import type { Env } from '../../env';

/**
 * The roadmap item this closes was explicit that the dev-server host tuning must be
 * SHIPPED, not described in a comment — a Vite server behind a public origin 403s on the
 * Host header and its HMR client dials a port the phone cannot reach. These tests are
 * what keep that true: they assert the emitted config, not the prose around it.
 */
describe('buildPreviewDevServerStep', () => {
  const step = buildPreviewDevServerStep();

  it('binds the port the container passthrough proxies to', () => {
    expect(step.port).toBe(PREVIEW_PORT);
    expect(step.env.PREVIEW_PORT).toBe(String(PREVIEW_PORT));
    expect(step.env.HOST).toBe('0.0.0.0');
  });

  it('emits a Vite config that accepts the public origin and points HMR back through it', () => {
    const vite = step.files.find((f) => f.path.endsWith('.mjs'));
    expect(vite).toBeTruthy();
    expect(vite!.contents).toContain('allowedHosts');
    expect(vite!.contents).toContain('preview.builderforce.ai');
    // The three HMR facts that make a phone reconnect: TLS, the PUBLIC host, port 443.
    expect(vite!.contents).toContain("protocol: 'wss'");
    expect(vite!.contents).toContain('clientPort: 443');
    // strictPort, or a port collision silently serves nothing through the passthrough.
    expect(vite!.contents).toContain('strictPort: true');
    // Merged over the project's own config — never a replacement.
    expect(vite!.contents).toContain('mergeConfig');
  });

  it('tells Metro/Expo the packager host so bundle URLs resolve from a phone', () => {
    expect(step.env.REACT_NATIVE_PACKAGER_HOSTNAME).toBe('preview.builderforce.ai');
    expect(step.env.EXPO_PACKAGER_PROXY_URL).toBe(PREVIEW_PUBLIC_ORIGIN);
    expect(step.files.some((f) => f.path.startsWith('metro.config'))).toBe(true);
  });

  it('always has a start candidate, and puts Wrangler ahead of the generic dev script', () => {
    expect(step.candidates.length).toBeGreaterThan(1);
    // Wrangler is first (for Cloudflare Workers), then Expo, then Vite/Next, then fallback
    expect(step.candidates[0]?.when).toContain('wrangler.toml');
    // The last candidate must match unconditionally, or a project with no marker file
    // would produce no command at all.
    expect(step.candidates[step.candidates.length - 1]?.when).toBeUndefined();
  });

  it('includes an install command to run before starting the dev server', () => {
    expect(step.installCommand).toBeTruthy();
    expect(step.installCommand).toContain('npm install');
  });

  it('includes Wrangler as a start candidate for Cloudflare Workers', () => {
    const wranglerCandidate = step.candidates.find((c) => [c.when ?? []].flat().includes('wrangler.toml'));
    expect(wranglerCandidate).toBeTruthy();
    expect(wranglerCandidate?.command).toContain('wrangler');
  });

  it('keys every framework off the PROJECT config, never a file the step generates', () => {
    // The generated overrides exist in EVERY workspace; a marker on one of them selected
    // that framework for every project (a Next app with a `dev` script started Vite).
    const generated = new Set(step.files.map((f) => f.path));
    for (const c of step.candidates) {
      for (const marker of [c.when ?? []].flat()) expect(generated.has(marker)).toBe(false);
    }
    const vite = step.candidates.find((c) => c.command.includes('npx vite'));
    expect([vite?.when ?? []].flat()).toEqual(expect.arrayContaining(['vite.config.ts', 'vite.config.js']));
    const next = step.candidates.find((c) => c.command.includes('next dev'));
    expect([next?.when ?? []].flat()).toEqual(expect.arrayContaining(['next.config.mjs', 'next.config.ts']));
  });

  it('starts bare React Native through the generated Metro override', () => {
    const metro = step.files.find((f) => f.path.startsWith('metro.config'))!;
    expect(step.candidates.some((c) => c.command.includes(`--config ${metro.path}`))).toBe(true);
  });

  it("loads the project's Vite config through Vite's own loader (TypeScript configs included)", () => {
    const vite = step.files.find((f) => f.path.endsWith('.mjs'))!;
    expect(vite.contents).toContain('loadConfigFromFile');
  });
});

describe('previewStepForRun', () => {
  const container = {} as Env['AGENT_CONTAINER'];
  beforeEach(() => {
    hasFeature.mockReset();
    hasFeature.mockResolvedValue(true);
    // Execution N is task N + 50 of project 9; no project is published unless a test says so.
    pub.ref.mockReset();
    pub.ref.mockImplementation(async (_env: unknown, _db: unknown, id: number) => ({ taskId: id + 50, projectId: 9, tenantId: 1 }));
    pub.published.mockReset();
    pub.published.mockResolvedValue(false);
  });

  it('is inert without the container binding, without an execution, and for an unpublished project', async () => {
    const mockDb = {} as any;
    pub.published.mockResolvedValue(true);
    expect(await previewStepForRun({} as Env, mockDb, 1, 1, 5)).toBeNull();
    expect(await previewStepForRun({ AGENT_CONTAINER: container } as Env, mockDb, 1, 1)).toBeNull();
    pub.published.mockResolvedValue(false);
    expect(await previewStepForRun({ AGENT_CONTAINER: container } as Env, mockDb, 1, 1, 5)).toBeNull();
    expect(hasFeature).not.toHaveBeenCalled();
  });

  it('regression: the retired PREVIEW_INGRESS_ENABLED flag gives an unpublished run no step', async () => {
    const env = { PREVIEW_INGRESS_ENABLED: 'true', AGENT_CONTAINER: container } as unknown as Env;
    expect(await previewStepForRun(env, {} as any, 1, null, 5)).toBeNull();
    expect((await handlePreviewOp(env, {} as any, { tenantId: 1, executionId: 5 }, { action: 'start' })).body)
      .toEqual({ ok: false, error: PREVIEW_UNPUBLISHED_MESSAGE, reason: 'unpublished' });
  });

  it('prepares only selected runs and checks their plan before reading secrets', async () => {
    const env = { PREVIEW_INGRESS_EXECUTIONS: '7, 42', AGENT_CONTAINER: container } as Env;
    const db = {} as Parameters<typeof previewStepForRun>[1];
    expect(await previewStepForRun(env, db, 1, 9)).toBeNull();
    expect(await previewStepForRun(env, db, 1, 9, 8)).toBeNull();
    expect(hasFeature).not.toHaveBeenCalled();
    expect((await previewStepForRun(env, db, 1, null, 42))?.port).toBe(PREVIEW_PORT);
    hasFeature.mockResolvedValue(false);
    expect(await previewStepForRun(env, db, 1, 9, 42)).toBeNull();
  });

  it('uses the persisted task of the execution for rollout before acquiring project secrets', async () => {
    const env = { PREVIEW_INGRESS_TASKS: '91', AGENT_CONTAINER: container } as Env;
    const db = {} as Parameters<typeof previewStepForRun>[1];
    pub.ref.mockResolvedValue({ taskId: 91, projectId: 9, tenantId: 1 });
    expect((await previewStepForRun(env, db, 1, null, 42))?.port).toBe(PREVIEW_PORT);
    expect(pub.ref).toHaveBeenCalledWith(env, db, 42, { tenantId: 1 });
    expect(pub.published).not.toHaveBeenCalled();
    pub.ref.mockResolvedValue({ taskId: 92, projectId: 9, tenantId: 1 });
    expect(await previewStepForRun(env, db, 1, 91, 42)).toBeNull();
    expect((await handlePreviewOp(env, db, { tenantId: 1, executionId: 42 }, { action: 'start', taskId: 91 })).body)
      .toMatchObject({ ok: false });
  });

  it('refuses lifecycle, status and minting for unselected executions before storage access', async () => {
    const env = { PREVIEW_INGRESS_EXECUTIONS: '7', AGENT_CONTAINER: container } as Env;
    const db = {} as Parameters<typeof previewStepForRun>[1];
    for (const action of ['start', 'ready', 'failed', 'probe']) {
      const result = await handlePreviewOp(env, db, { tenantId: 1, executionId: 8 }, { action, executionId: 7 });
      expect(result.body).toMatchObject({ ok: false });
    }
    // Execution 8's project is unpublished, and the refusal says so.
    expect(await resolvePreviewRunState(env, db, 1, 8)).toEqual({ status: 'unavailable', detail: PREVIEW_UNPUBLISHED_MESSAGE });
    expect(await mintPreviewForExecution(env, db, 1, 8)).toEqual({ available: false, detail: PREVIEW_UNPUBLISHED_MESSAGE });
  });

  it('checks the tenant-owned project lease before probing its execution', async () => {
    const select = vi.fn().mockReturnValueOnce({ from: () => ({ where: () => ({
      orderBy: () => ({ limit: async () => [{ executionId: 8 }] }),
    }) }) });
    const env = { PREVIEW_INGRESS_EXECUTIONS: '7', AGENT_CONTAINER: container } as Env;
    const db = { select } as unknown as Parameters<typeof mintPreviewForProject>[1];
    expect(await mintPreviewForProject(env, db, 1, 9)).toEqual({ available: false, detail: PREVIEW_UNPUBLISHED_MESSAGE });
    expect(select).toHaveBeenCalledTimes(1);
  });

  it('produces the step once the run\'s project is published, with no operator allow-list', async () => {
    pub.published.mockResolvedValue(true);
    // Mock db that returns empty secrets
    const mockDb = {
      select: () => ({ from: () => ({ where: () => Promise.resolve([]) }) }),
    } as any;
    const step = await previewStepForRun({ AGENT_CONTAINER: container } as Env, mockDb, 1, 1, 5);
    expect(step?.port).toBe(PREVIEW_PORT);
    expect(pub.published).toHaveBeenCalledWith(expect.anything(), mockDb, { taskId: 55, projectId: 9, tenantId: 1 });
  });

  it('gives a tenant whose plan lacks livePreview no step, so its run never starts a dev server', async () => {
    pub.published.mockResolvedValue(true);
    hasFeature.mockResolvedValue(false);
    const step = await previewStepForRun({ AGENT_CONTAINER: container } as Env, {} as any, 1, 1, 5);
    expect(step).toBeNull();
    expect(hasFeature).toHaveBeenCalledWith(expect.anything(), 1, null, 'livePreview');
  });

  it('builds a step without secrets for a run that has no project', async () => {
    pub.published.mockResolvedValue(true);
    const step = await previewStepForRun({ AGENT_CONTAINER: container } as Env, {} as any, 1, null, 5);
    expect(step?.port).toBe(PREVIEW_PORT);
  });
});

describe('capacityMessage', () => {
  it('tells a tenant at its own cap what to do, and never blames them for the global one', () => {
    const mine = capacityMessage({ ok: false, reason: 'tenant_cap', limit: PREVIEW_TENANT_CONCURRENCY_CAP });
    expect(mine).toContain(String(PREVIEW_TENANT_CONCURRENCY_CAP));
    expect(capacityMessage({ ok: false, reason: 'global_budget', limit: 15 })).not.toContain('workspace');
  });
});
