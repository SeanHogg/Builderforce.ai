import { describe, expect, it, vi } from 'vitest';
import { type ManifestFileStore } from './appManifestToolCatalog';
import { type BuiltinCtx } from './builtinToolContext';
import { listBuiltinTools } from './builtinMcpService';
import { RUNTIME_AGENTS_TOOLS, runtimeAgentsListTool } from './runtimeAgentsToolCatalog';

const PROJECT_ID = 7;
const VALID = { version: 1, services: { web: { runtime: 'node', command: 'node server.js', port: 3000 } } };
const withAgent = (agent: Record<string, unknown>) => ({ ...VALID, capabilities: { agents: {} }, agents: { triage: agent } });

function memoryFiles(text: string | null): ManifestFileStore {
  return {
    read: vi.fn(async () => (text === null ? null : { path: '.builderforce/builderforce.json', text })),
    write: async () => { throw new Error('runtime.agents tools never write the manifest'); },
  };
}

/** The caller owns PROJECT_ID only; the tenant comes from ctx. */
const ctx = {
  tenantId: 1,
  projects: {
    getProject: vi.fn(async (id: number, tenantId: number) => {
      if (id !== PROJECT_ID || tenantId !== 1) throw new Error('not found');
      return { id };
    }),
  },
} as unknown as BuiltinCtx;

const list = (manifest: unknown | null, files = memoryFiles(manifest === null ? null : JSON.stringify(manifest))) => ({ files, tool: runtimeAgentsListTool(files) });

describe('runtime.agents tools', () => {
  it('regression: no runtime.agents tool is offered that no host on this side can run', () => {
    expect(RUNTIME_AGENTS_TOOLS.map((tool) => [tool.tool, tool.mutates])).toEqual([['runtime.agents.list', false]]);
    expect(listBuiltinTools().map((entry) => entry.tool).filter((tool) => tool.startsWith('runtime.agents.'))).toEqual(['runtime.agents.list']);
  });

  it('refuses a project the caller does not own without touching the manifest', async () => {
    const { tool, files } = list(withAgent({ role: 'developer' }));
    expect(await tool.run(ctx, { projectId: 99 })).toMatchObject({ ok: false });
    expect(files.read).not.toHaveBeenCalled();
  });

  it('resolves the project through the ctx tenant, not an argument', async () => {
    const { tool } = list(withAgent({ role: 'developer' }));
    await tool.run(ctx, { projectId: PROJECT_ID, userId: 'someone-else', tenantId: 2 });
    expect(ctx.projects.getProject).toHaveBeenLastCalledWith(PROJECT_ID, 1);
  });

  it('lists the declared agents with ids, roles and tools', async () => {
    const { tool } = list(withAgent({ role: 'developer', tools: ['env.fs.read', 'tasks.list'] }));
    expect(await tool.run(ctx, { projectId: PROJECT_ID })).toMatchObject({ ok: true, agents: [{ id: 'triage', role: 'developer', tools: ['env.fs.read', 'tasks.list'] }] });
  });

  it('names a missing, an unreadable and an invalid manifest', async () => {
    expect(await list(null).tool.run(ctx, { projectId: PROJECT_ID })).toMatchObject({ ok: false, code: 'manifest-missing' });
    expect(await list(null, memoryFiles('{ not json')).tool.run(ctx, { projectId: PROJECT_ID })).toMatchObject({ ok: false, code: 'manifest-invalid' });
    expect(await list({ version: 1, services: { web: { port: 3000 } } }).tool.run(ctx, { projectId: PROJECT_ID })).toMatchObject({ ok: false, code: 'manifest-invalid' });
  });
});
