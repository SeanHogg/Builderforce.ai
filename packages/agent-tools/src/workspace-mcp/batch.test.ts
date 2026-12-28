import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import { withInProcessMcp } from '@seanhogg/builderforce-mcp/server';
import { CORE_TOOLS, toolSideEffect } from '../index.js';
import { nodeWorkspaceFs } from '../node-workspace.js';
import { createRepoCapabilities } from '../workspace.js';
import { createWorkspaceMcpServer, createWorkspaceMcpTools } from './index.js';
import { runWorkspaceBatch } from './batch.js';

it('derives the public tools from explicit workspace registrations and fails closed on writes', async () => {
  const tools = createWorkspaceMcpTools(vi.fn(), { analyzeCodebase: true });
  for (const def of CORE_TOOLS.filter(t => t.workspace)) {
    const row = tools.find(t => t.name === 'workspace__' + (def.workspace?.name ?? def.name));
    expect(row?.effect).toBe(toolSideEffect(def.name) === 'read' ? 'read' : 'write');
    if (def.workspace?.adapter !== 'filter') expect(row?.description).toBe(def.schema.function.description);
    else expect(row?.inputSchema.required).toEqual(['text']);
  }
  const write = tools.find(t => t.effect === 'write')!;
  const run = vi.fn();
  const report = await runWorkspaceBatch([{ ...write, run, batch: 'auto' }], {});
  expect(report.results[0]?.status).toBe('excluded');
  expect(run).not.toHaveBeenCalled();
  for (const inputs of [{ workspace__analyze: {} }, { workspace__run_all: {} },
    { workspace__scan: { projectRoot: 'other' } }, { workspace__git_push: {} }]) {
    await expect(runWorkspaceBatch(tools, { inputs })).rejects.toThrow(/ineligible/);
  }
});

it('isolates failures and omits source content in a batch', async () => {
  const [row] = createWorkspaceMcpTools(vi.fn());
  const report = await runWorkspaceBatch([
    { ...row!, run: async () => { throw Error('broken'); } },
    { ...row!, name: 'workspace__example', run: async () => ({ ok: true, content: 'private text' }) },
  ], {});
  expect(report).toMatchObject({ ok: false, failed: 1, ran: 1 });
  expect(JSON.stringify(report)).not.toContain('private text');
});

it('runs the new analysis tools and one aggregate request over real files', async () => {
  const root = await mkdtemp(join(tmpdir(), 'workspace-all-'));
  try {
    const body = 'export function compute(values: number[]) {\n  let cost = 0;\n' +
      Array.from({ length: 28 }, (_, i) => '  cost += values[' + i + '] * ' + i + ';').join('\n') +
      '\n  return cost;\n}\n';
    await writeFile(join(root, 'a.ts'), "import './b';\n" + body);
    await writeFile(join(root, 'b.ts'), "import './a';\n" + body);
    const { repoRead } = createRepoCapabilities(nodeWorkspaceFs(root));
    const resolve = vi.fn(() => ({ root, caps: { capabilities: new Set(['repo.read'] as const), repoRead } }));
    const tools = createWorkspaceMcpTools(resolve);
    await withInProcessMcp(createWorkspaceMcpServer(tools), async client => {
      const call = async (name: string, args = {}) => (await client.callTool({
        name: 'workspace__' + name, arguments: args,
      })).structuredContent;
      expect(await call('graph', { path: 'a.ts' })).toMatchObject({ ok: true, path: 'a.ts' });
      expect(await call('architecture')).toMatchObject({ ok: true, findings: [expect.objectContaining({ ruleId: 'cycle' })] });
      expect(await call('duplicates')).toMatchObject({ ok: true, total: expect.any(Number), findings: expect.arrayContaining([
        expect.objectContaining({ ruleId: 'duplicate-implementation' }),
      ]) });
      expect(await call('analyze_run_efficiency', { trace: { spans: [{ stage: 'start', ms: 2, startedAt: 0, step: 0 }] } }))
        .toMatchObject({ ok: true });
      expect(await call('measure_code_size', { path: '../other' })).toHaveProperty('error');
      resolve.mockClear();
      const report = await call('run_all', { inputs: {
        workspace__run_guards: { calls: [{ tool: 'git_push', args: {}, data: { ok: false } }] },
        workspace__evaluate_improvement: { metrics: [{ name: 'ms', before: 20, after: 10 }], remaining: 1 },
      } });
      expect(report).toMatchObject({ results: expect.arrayContaining([
        expect.objectContaining({ tool: 'workspace__run_guards', status: 'ran' }),
        expect.objectContaining({ tool: 'workspace__evaluate_improvement', status: 'ran' }),
        expect.objectContaining({ tool: 'workspace__scan', status: 'ran' }),
        expect.objectContaining({ tool: 'workspace__analyze_cpu_profile', status: 'needs-input' }),
      ]) });
      expect(resolve).toHaveBeenCalledTimes(1);
    });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}, 60_000);
