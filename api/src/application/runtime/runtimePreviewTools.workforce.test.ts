/**
 * WC-G019 — the cloud `runtime.workforce_*` tools reach the session container's workforce. (The existing
 * `runtimePreviewTools.test.ts` pins the not-attached shape; this pins the attached routing and its gates.)
 */
import { describe, expect, it, vi } from 'vitest';
import { BROWSER_RUN_NOT_ATTACHED, WORKFORCE_TOOL_IDS } from '@builderforce/creation-canvas-contract';
import { runContainerRuntimeTool, type ContainerRuntimeDeps, type RuntimeToolCaller } from './runtimePreviewTools';
import type { ContainerWorkforceHost } from './containerWorkforce';
import { TenantRole } from '../../domain/shared/types';

const developer = { env: {}, db: {}, tenantId: 3, role: TenantRole.DEVELOPER } as unknown as RuntimeToolCaller;
const viewer = { ...developer, role: TenantRole.VIEWER } as RuntimeToolCaller;

function deps(host: ContainerWorkforceHost | undefined, overrides: Partial<ContainerRuntimeDeps> = {}): ContainerRuntimeDeps {
  return {
    projectInTenant: vi.fn(async () => true),
    hasLivePreview: vi.fn(async () => true),
    loadPreviewSession: vi.fn(),
    loadProjectPreviewSession: vi.fn(),
    mintPreviewForExecution: vi.fn(),
    captureWebScreenshot: vi.fn(),
    getLatestBlueprint: vi.fn(),
    secretValues: vi.fn(),
    runInSandbox: vi.fn(),
    previewControl: vi.fn(),
    workforce: () => host,
    ...overrides,
  } as unknown as ContainerRuntimeDeps;
}

describe('runContainerRuntimeTool — the container workforce', () => {
  it('regression: cloud workforce_status reaches the container run instead of workforceNotAttached', async () => {
    const host: ContainerWorkforceHost = { call: vi.fn(async () => ({ ok: true as const, result: { agents: [{ id: 'executive' }] } })) };
    const d = deps(host);
    const out = await runContainerRuntimeTool(developer, 'runtime.workforce_status', { projectId: 9 }, d);
    expect(out).toMatchObject({ ok: true, target: 'container', agents: [{ id: 'executive' }] });
    expect(host.call).toHaveBeenCalledWith(9, 'runtime.workforce_status', {});
    // The workforce is not a preview: no lease is read, no dev server minted.
    expect(d.loadProjectPreviewSession).not.toHaveBeenCalled();
    expect(d.mintPreviewForExecution).not.toHaveBeenCalled();
  });

  it('regression: assign carries agentId and task to the container run, and nothing else', async () => {
    const host: ContainerWorkforceHost = { call: vi.fn(async () => ({ ok: true as const, result: { agentId: 'writer', assignmentId: 'a1' } })) };
    await runContainerRuntimeTool(developer, 'runtime.workforce_assign', { projectId: 9, agentId: 'writer', task: 'Draft', executionId: 41 }, deps(host));
    expect(host.call).toHaveBeenCalledWith(9, 'runtime.workforce_assign', { agentId: 'writer', task: 'Draft' });
  });

  it('keeps answering workforceNotAttached() (same shape) when no container run is attached', async () => {
    for (const tool of WORKFORCE_TOOL_IDS) {
      expect(await runContainerRuntimeTool(developer, tool, { projectId: 9 }, deps({ call: async () => null })))
        .toMatchObject({ ok: false, code: BROWSER_RUN_NOT_ATTACHED, target: null });
      expect(await runContainerRuntimeTool(developer, tool, { projectId: 9 }, deps(undefined)))
        .toMatchObject({ ok: false, code: BROWSER_RUN_NOT_ATTACHED, target: null });
    }
  });

  it('the tenant boundary still comes first', async () => {
    const host: ContainerWorkforceHost = { call: vi.fn() };
    const out = await runContainerRuntimeTool(developer, 'runtime.workforce_status', { projectId: 9 }, deps(host, { projectInTenant: vi.fn(async () => false) }));
    expect(out).toMatchObject({ ok: false, error: 'Project not found in this workspace' });
    expect(host.call).not.toHaveBeenCalled();
  });

  it('a viewer may read the workforce but not launch, assign to or stop it', async () => {
    const host: ContainerWorkforceHost = { call: vi.fn(async () => ({ ok: true as const, result: {} })) };
    for (const tool of ['runtime.workforce_launch', 'runtime.workforce_assign', 'runtime.workforce_stop'] as const) {
      expect(await runContainerRuntimeTool(viewer, tool, { projectId: 9, agentId: 'a', task: 't' }, deps(host))).toMatchObject({ ok: false, code: 'forbidden' });
    }
    expect(host.call).not.toHaveBeenCalled();
    expect(await runContainerRuntimeTool(viewer, 'runtime.workforce_status', { projectId: 9 }, deps(host))).toMatchObject({ ok: true });
  });

  it('an agent caller (a cloud run, no role) runs at developer level', async () => {
    const host: ContainerWorkforceHost = { call: vi.fn(async () => ({ ok: true as const, result: {} })) };
    const agent = { env: {}, db: {}, tenantId: 3, isAgent: true } as unknown as RuntimeToolCaller;
    expect(await runContainerRuntimeTool(agent, 'runtime.workforce_launch', { projectId: 9, start: true }, deps(host))).toMatchObject({ ok: true });
    expect(host.call).toHaveBeenCalledWith(9, 'runtime.workforce_launch', { start: true });
  });
});
