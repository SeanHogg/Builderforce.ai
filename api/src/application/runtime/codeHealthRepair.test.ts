import { expect, it } from 'vitest';
import { createFinishHook } from '@builderforce/agent-run';
import { createRepoCapabilities, memoryWorkspaceFs, ToolRegistry, writeFileTool } from '@builderforce/agent-tools';
import { createCodeHealthStop, staticSessionDelta } from '@builderforce/agent-tools/run-delta';
import { policyCtx } from '../../../../packages/agent-run/test/support/policyContext';

it('regression: requests a specific repair, checks the shared write and reuses the clean measurement', async () => {
  const path = 'src/refresh.ts';
  const helpers = 'const load = async () => 1;\nconst save = (n: number) => n + 1;\n';
  const before = helpers + 'export async function refresh() { return load(); }';
  const fs = memoryWorkspaceFs({ [path]: helpers + 'export async function refresh() { load().then(save); }' });
  const caps = { ...createRepoCapabilities(fs), capabilities: new Set(['repo.write' as const, 'repo.read' as const]) };
  const registry = new ToolRegistry([writeFileTool]);
  let measurements = 0;
  const codeHealth = createCodeHealthStop({
    root: () => '/workspace', maxRounds: () => 2,
    stamp: async paths => JSON.stringify(paths.map(file => fs.files.get(file))),
    measure: async (paths, signal) => {
      measurements++;
      return staticSessionDelta(paths, {
        before: async file => file === path ? before : null, after: async file => fs.files.get(file) ?? null,
      }, signal);
    },
    onError: error => { throw error; },
  });
  const finish = createFinishHook({ codeHealth });
  const ctx = policyCtx();
  ctx.state.writtenPaths = [path];
  ctx.content = 'Updated refresh.';
  const prompt = await finish.openWork?.(ctx);
  expect(prompt).toContain('floating-promise');
  expect(prompt).toContain(path);
  // A scripted repair turn keeps the regression offline and repeatable.
  const content = helpers + 'export async function refresh() { return load().then(save); }';
  expect((await registry.dispatch('write_file', { path, content }, { caps })).data).toMatchObject({ ok: true });
  expect(fs.files.get(path)).toBe(content);
  const testPath = 'src/refresh.test.ts';
  const test = "import { it, expect } from 'vitest';\nimport { refresh } from './refresh';\nit('regression: returns the saved result', async () => expect(await refresh()).toBe(2));";
  expect((await registry.dispatch('write_file', { path: testPath, content: test }, { caps })).data).toMatchObject({ ok: true });
  ctx.state.writtenPaths = [path, testPath];
  expect(await finish.openWork?.(ctx)).toBeFalsy();
  expect(await finish.openWork?.(ctx)).toBeFalsy();
  expect(measurements).toBe(2);
  expect(ctx.state.finish.codeHealthRounds).toBe(1);
});
