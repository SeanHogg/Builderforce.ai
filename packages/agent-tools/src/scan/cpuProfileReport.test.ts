import { expect, it } from 'vitest';
import { buildCoreToolRegistry } from '../core-tools.js';
import { toolOutputCap } from '@builderforce/tool-output-policy';
import { profileReport } from './cpuProfileReport.js';

const frame = (id: number, functionName: string, url = '', children: number[] = []) =>
  ({ id, callFrame: { functionName, url, lineNumber: 7 }, children });
const nodes = [
  frame(1, '(root)', '', [2, 4, 5]),
  frame(2, 'check', 'file:///private/x/packages/code/check.ts?key=hidden', [3]),
  frame(3, 'RegExp: [^\\n]{501}'),
  frame(4, '(idle)'),
  frame(5, 'tokenSet', 'file:///private/x/packages/agent-tools/src/run-delta/engine/renames.ts'),
];
const profile = { nodes, samples: [3, 3, 4, 5] };

it('attributes regex samples once, excludes idle time and keeps profile literals and absolute paths private', () => {
  const report = profileReport(profile);
  expect(report).toEqual(profileReport({ ...profile, nodes: [...nodes].reverse() }));
  expect(report.totalSamples).toBe(3);
  expect(report.hotspots[0]).toMatchObject({ module: 'packages/code/check.ts', samples: 2, line: 8 });
  expect(report.findings.map(row => row.ruleId)).toEqual(['long-line-regex', 'rename-tokenization']);
  expect(JSON.stringify(report)).not.toMatch(/private|hidden|501/);
});

it('compares active sample shares across different sample counts and line moves', () => {
  const earlier = { nodes: nodes.map(n => ({ ...n, callFrame: { ...n.callFrame, lineNumber: 3 } })), samples: [3, 5, 5, 5] };
  expect(profileReport(profile, earlier, 1)).toMatchObject({
    beforeSamples: 4, changes: [{ beforePct: 25, afterPct: 66.67, deltaPoints: 41.67 }],
  });
});

it('rejects empty, unresolved, idle-only and ambiguously parented samples', () => {
  for (const samples of [[], [9], [4]]) expect(() => profileReport({ nodes, samples })).toThrow();
  expect(() => profileReport({ ...profile, nodes: [...nodes, frame(6, 'other', '', [3])] })).toThrow();
});

it('dispatches through the runtime registry with read gating and bounded output', async () => {
  const registry = buildCoreToolRegistry();
  const name = 'analyze_cpu_profile';
  const data = {
    nodes: Array.from({ length: 25 }, (_, i) => frame(i, 'x'.repeat(100) + i, 'packages/' + 'y'.repeat(250))),
    samples: Array.from({ length: 25 }, (_, i) => i),
  };
  let reads = 0;
  const dispatch = (granted: boolean, limit = 25) => registry.dispatch(name, { profile: 'run.cpuprofile', limit }, {
    caps: {
      capabilities: new Set(granted ? ['repo.read'] : []),
      repoRead: { readFile: async () => { reads++; return { ok: true, content: JSON.stringify(data) }; } },
    },
  } as never);
  expect((await dispatch(false)).data.ok).toBe(false);
  expect((await dispatch(true, 26)).data.ok).toBe(false);
  expect(reads).toBe(0);
  const result = await dispatch(true);
  expect(result.data).toMatchObject({ ok: true, totalSamples: 25, truncated: true });
  expect(JSON.stringify(result.data).length).toBeLessThanOrEqual(toolOutputCap(name));
});
