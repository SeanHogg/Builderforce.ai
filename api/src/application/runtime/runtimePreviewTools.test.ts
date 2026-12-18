import { describe, expect, it, vi } from 'vitest';
import { BROWSER_RUN_NOT_ATTACHED, RUNTIME_TOOL_IDS, WORKFORCE_TOOL_IDS } from '@builderforce/creation-canvas-contract';
import type { AppBlueprint } from '@builderforce/creation-canvas-contract';
import { OPEN_BROWSER_RUN, runContainerRuntimeTool, type ContainerRuntimeDeps, type RuntimeToolCaller } from './runtimePreviewTools';
import { runWithinBudget } from './containerPreviewControl';
import { ScreenshotUnavailableError } from '../web/webScreenshot';
import { RUNTIME_PREVIEW_TOOLS } from '../llm/runtimeToolCatalog';
import { CLOUD_AGENT_PLATFORM_TOOLS } from '../llm/cloudAgentToolset';
import { TenantRole } from '../../domain/shared/types';
import type { PreviewSessionRow } from './previewSessions';
import { PREVIEW_UNPUBLISHED_MESSAGE } from './previewPublished';

const developer = { env: { AGENT_CONTAINER: {} }, db: {}, tenantId: 3, role: TenantRole.DEVELOPER } as unknown as RuntimeToolCaller;
const viewer = { ...developer, role: TenantRole.VIEWER } as RuntimeToolCaller;
const LIVE = { available: true as const, url: 'https://preview.builderforce.ai/tok/', expiresInSeconds: 900, executionId: 41, status: 'live' as const };
const LEASE: PreviewSessionRow = { executionId: 41, projectId: 9, port: 5173, status: 'live', detail: null, lastSeenAt: new Date(0) };
const SECRET = 'sk_live_supersecret';

function deps(overrides: Partial<ContainerRuntimeDeps> = {}): ContainerRuntimeDeps {
  return {
    projectInTenant: vi.fn(async () => true),
    hasLivePreview: vi.fn(async () => true),
    // The run's project is published (preview allowed) unless a test says otherwise.
    previewAccess: vi.fn(async () => ({ ok: true as const })),
    projectPublished: vi.fn(async () => true),
    loadPreviewSession: vi.fn(async () => LEASE),
    loadProjectPreviewSession: vi.fn(async () => LEASE),
    mintPreviewForExecution: vi.fn(async () => LIVE),
    captureWebScreenshot: vi.fn(async () => ({
      url: LIVE.url, imageDataUrl: 'data:image/jpeg;base64,AAA', mimeType: 'image/jpeg', width: 1280, height: 800,
      viewport: 'desktop' as const, fullPage: false, byteSize: 3, provider: 'cloudflare-browser-rendering' as const, capturedAt: '2026-11-18T00:00:00Z',
    })),
    getLatestBlueprint: vi.fn(async () => ({ services: [{ verifyCommand: 'npx tsc --noEmit' }, { verifyCommand: 'npx tsc --noEmit' }, { verifyCommand: null }] }) as unknown as AppBlueprint),
    secretValues: vi.fn(async () => ({ STRIPE_KEY: SECRET })),
    runInSandbox: vi.fn(async () => ({ ok: true, exitCode: 0, stdout: 'ok' })),
    previewControl: vi.fn(async () => ({ ok: true, lines: [`booting with ${SECRET}`, 'ready'], running: true, exitCode: null })),
    ...overrides,
  };
}

describe('runtime.* catalog', () => {
  it('is one catalog row per shared tool definition, run_verify mutating', () => {
    expect(RUNTIME_PREVIEW_TOOLS.map((t) => t.tool)).toEqual([...RUNTIME_TOOL_IDS]);
    expect(RUNTIME_PREVIEW_TOOLS.find((t) => t.tool === 'runtime.run_verify')?.mutates).toBe(true);
  });

  it('is granted to cloud agents', () => {
    for (const tool of RUNTIME_TOOL_IDS) expect(CLOUD_AGENT_PLATFORM_TOOLS).toContain(tool);
  });
});

describe('runContainerRuntimeTool — gates', () => {
  it('checks a resolved project lease before accessing data or controls', async () => {
    const previewAccess = vi.fn(async () => ({ ok: false as const, reason: 'no_execution' as const })) as unknown as ContainerRuntimeDeps['previewAccess'];
    const d = deps({ previewAccess });
    const caller = { ...developer };
    for (const tool of RUNTIME_TOOL_IDS) {
      expect(await runContainerRuntimeTool(caller, tool, { projectId: 9 }, d)).toMatchObject({ code: BROWSER_RUN_NOT_ATTACHED });
    }
    expect(previewAccess).toHaveBeenCalledWith(caller.env, 41, { tenantId: 3 }, caller.db);
    expect(d.previewControl).not.toHaveBeenCalled();
    expect(d.runInSandbox).not.toHaveBeenCalled();
    expect(d.mintPreviewForExecution).not.toHaveBeenCalled();
    vi.mocked(previewAccess).mockResolvedValue({ ok: true });
    expect(await runContainerRuntimeTool(caller, 'runtime.preview_restart', { projectId: 9 }, d)).toMatchObject({ ok: true });
  });

  it('tells the agent in plain words that preview waits on publishing, for a refused run of this project', async () => {
    const previewAccess = vi.fn(async () => ({ ok: false as const, reason: 'unpublished' as const })) as unknown as ContainerRuntimeDeps['previewAccess'];
    const d = deps({ previewAccess });
    const out = await runContainerRuntimeTool(developer, 'runtime.preview_url', { projectId: 9 }, d);
    expect(out).toMatchObject({ ok: false, code: BROWSER_RUN_NOT_ATTACHED });
    expect(String(out.reason)).toContain(PREVIEW_UNPUBLISHED_MESSAGE);
    expect(await runContainerRuntimeTool(developer, 'runtime.preview_status', { projectId: 9 }, d))
      .toMatchObject({ ok: true, live: false, declined: [{ targetId: 'container', code: 'noContainerPreview', detail: PREVIEW_UNPUBLISHED_MESSAGE }] });
    expect(d.mintPreviewForExecution).not.toHaveBeenCalled();
    expect(d.previewControl).not.toHaveBeenCalled();
  });

  it('says the project is unpublished when no run holds a preview because it never could', async () => {
    const d = deps({ loadProjectPreviewSession: vi.fn(async () => null), projectPublished: vi.fn(async () => false) });
    const out = await runContainerRuntimeTool(developer, 'runtime.preview_logs', { projectId: 9 }, d);
    expect(String(out.reason)).toContain(PREVIEW_UNPUBLISHED_MESSAGE);
    expect(d.projectPublished).toHaveBeenCalledWith(developer, 9);
    // A published project with no run says nothing about publishing.
    const published = deps({ loadProjectPreviewSession: vi.fn(async () => null) });
    expect(String((await runContainerRuntimeTool(developer, 'runtime.preview_logs', { projectId: 9 }, published)).reason))
      .not.toContain(PREVIEW_UNPUBLISHED_MESSAGE);
  });

  it("does not blame publishing for another project's refused run", async () => {
    const previewAccess = vi.fn(async () => ({ ok: false as const, reason: 'unpublished' as const })) as unknown as ContainerRuntimeDeps['previewAccess'];
    const d = deps({ previewAccess, loadPreviewSession: vi.fn(async () => ({ ...LEASE, projectId: 77 })) });
    const out = await runContainerRuntimeTool(developer, 'runtime.preview_url', { projectId: 9, executionId: 41 }, d);
    expect(out).toMatchObject({ ok: false, code: BROWSER_RUN_NOT_ATTACHED });
    expect(String(out.reason)).not.toContain(PREVIEW_UNPUBLISHED_MESSAGE);
  });

  it('refuses a project outside the workspace before reading anything', async () => {
    const d = deps({ projectInTenant: vi.fn(async () => false) });
    expect(await runContainerRuntimeTool(developer, 'runtime.preview_url', { projectId: 9 }, d)).toMatchObject({ ok: false });
    expect(d.loadProjectPreviewSession).not.toHaveBeenCalled();
  });

  it('denies a viewer an ad-hoc command, but runs the declared verify commands', async () => {
    const d = deps();
    expect(await runContainerRuntimeTool(viewer, 'runtime.run_verify', { projectId: 9, command: 'curl evil' }, d)).toMatchObject({ ok: false, code: 'forbidden' });
    expect(d.runInSandbox).not.toHaveBeenCalled();
    expect(await runContainerRuntimeTool(viewer, 'runtime.run_verify', { projectId: 9 }, d)).toMatchObject({ ok: true });
    expect(d.runInSandbox).toHaveBeenCalledWith(viewer.env, 41, 'npx tsc --noEmit', expect.any(Number));
  });

  it('lets an agent run an ad-hoc command', async () => {
    const agent = { env: { AGENT_CONTAINER: {} }, db: {}, tenantId: 3, isAgent: true } as unknown as RuntimeToolCaller;
    expect(await runContainerRuntimeTool(agent, 'runtime.run_verify', { projectId: 9, command: 'npm test' }, deps())).toMatchObject({ ok: true });
  });

  it('answers a plan without livePreview with a plan-limit code', async () => {
    expect(await runContainerRuntimeTool(developer, 'runtime.preview_status', { projectId: 9 }, deps({ hasLivePreview: vi.fn(async () => false) })))
      .toMatchObject({ ok: false, code: 'plan_limit' });
  });

  it('rejects an execution that belongs to another project', async () => {
    const d = deps({ loadPreviewSession: vi.fn(async () => ({ ...LEASE, projectId: 77 })) });
    expect(await runContainerRuntimeTool(developer, 'runtime.preview_url', { projectId: 9, executionId: 41 }, d))
      .toMatchObject({ ok: false, error: 'That run does not belong to this project.' });
    expect(d.mintPreviewForExecution).not.toHaveBeenCalled();
  });

  it('says the run is in the browser — never waits — when no container holds a preview', async () => {
    const d = deps({ loadProjectPreviewSession: vi.fn(async () => null) });
    const out = await runContainerRuntimeTool(developer, 'runtime.preview_screenshot', { projectId: 9 }, d);
    expect(out).toMatchObject({ ok: false, code: BROWSER_RUN_NOT_ATTACHED, target: null });
    expect(String(out.reason)).toContain(OPEN_BROWSER_RUN);
    expect(String(out.reason)).not.toMatch(/Run in your browser/);
    expect(await runContainerRuntimeTool(developer, 'runtime.preview_status', { projectId: 9 }, d))
      .toMatchObject({ ok: true, live: false, code: BROWSER_RUN_NOT_ATTACHED, declined: [{ targetId: 'container', code: 'noContainerPreview' }] });
  });

  it('answers every workforce tool with the browser run, even with a container preview live — a workforce runs only in the tab', async () => {
    const d = deps();
    for (const tool of WORKFORCE_TOOL_IDS) {
      const out = await runContainerRuntimeTool(developer, tool, { projectId: 9, agentId: 'executive', task: 'Go.' }, d);
      expect(out).toMatchObject({ ok: false, code: BROWSER_RUN_NOT_ATTACHED, target: null });
      expect(out.reason).toBe(
        "No browser run is attached for this project. Ask the user to open the project's preview in Builderforce (Studio or the Creation Canvas App view) "
        + "so the app runs in their browser, or in VS Code to run /launch (the BuilderForce chat's workspace_launch_app tool). "
        + 'A run that started before the agents were declared must be restarted.',
      );
    }
    expect(d.mintPreviewForExecution).not.toHaveBeenCalled();
    expect(d.loadProjectPreviewSession).not.toHaveBeenCalled();
    // The tenant boundary still comes first.
    const outside = deps({ projectInTenant: vi.fn(async () => false) });
    expect(await runContainerRuntimeTool(developer, 'runtime.workforce_launch', { projectId: 9 }, outside)).toMatchObject({ ok: false, error: 'Project not found in this workspace' });
  });
});

describe('runContainerRuntimeTool — the container target', () => {
  it('reports the container target and its service', async () => {
    expect(await runContainerRuntimeTool(developer, 'runtime.preview_status', { projectId: 9 }, deps())).toMatchObject({
      ok: true, target: 'container', status: 'live', services: [{ id: 'app', state: 'live', url: LIVE.url }],
    });
  });

  it('screenshots the preview URL through Browser Rendering, relaying an unavailable reason', async () => {
    const d = deps();
    expect(await runContainerRuntimeTool(developer, 'runtime.preview_screenshot', { projectId: 9, viewport: 'mobile' }, d))
      .toMatchObject({ ok: true, target: 'container', imageDataUrl: 'data:image/jpeg;base64,AAA' });
    expect(d.captureWebScreenshot).toHaveBeenCalledWith(developer.env, LIVE.url, { viewport: 'mobile' });
    const off = deps({ captureWebScreenshot: vi.fn(async () => { throw new ScreenshotUnavailableError('unconfigured', 'not set up'); }) });
    expect(await runContainerRuntimeTool(developer, 'runtime.preview_screenshot', { projectId: 9 }, off))
      .toMatchObject({ ok: false, code: 'unconfigured', reason: 'not set up' });
  });

  it('reads the dev-server tail without minting, secrets redacted', async () => {
    const d = deps();
    const out = await runContainerRuntimeTool(developer, 'runtime.preview_logs', { projectId: 9, lines: 20 }, d);
    expect(d.previewControl).toHaveBeenCalledWith(developer.env, 41, '/sandbox/preview/logs', { lines: 20 });
    expect(d.mintPreviewForExecution).not.toHaveBeenCalled();
    expect(out).toMatchObject({ ok: true, lines: ['booting with «redacted»', 'ready'] });
  });

  it('restarts the dev server through the container', async () => {
    const d = deps();
    expect(await runContainerRuntimeTool(developer, 'runtime.preview_restart', { projectId: 9 }, d)).toMatchObject({ ok: true, restarted: true });
    expect(d.previewControl).toHaveBeenCalledWith(developer.env, 41, '/sandbox/preview/restart');
  });

  it('runs each declared verify command once, output redacted', async () => {
    const d = deps({ runInSandbox: vi.fn(async () => ({ ok: true, exitCode: 2, stdout: `error TS2322 near ${SECRET}` })) });
    const out = await runContainerRuntimeTool(developer, 'runtime.run_verify', { projectId: 9, executionId: 41 }, d);
    expect(d.runInSandbox).toHaveBeenCalledTimes(1);
    expect(out).toMatchObject({ ok: false, results: [{ command: 'npx tsc --noEmit', ok: false, exitCode: 2, output: 'error TS2322 near «redacted»' }] });
  });
});

describe('runWithinBudget', () => {
  it('hands each command the time left and skips what the budget cannot cover', async () => {
    let clock = 0;
    const run = vi.fn(async (_command: string, timeoutMs: number) => { clock += 60_000; return timeoutMs; });
    const out = await runWithinBudget(['a', 'b', 'c'], run, 90_000, () => clock);
    expect(out).toEqual([{ command: 'a', result: 90_000 }, { command: 'b', result: 30_000 }, { command: 'c', skipped: true }]);
  });
});
