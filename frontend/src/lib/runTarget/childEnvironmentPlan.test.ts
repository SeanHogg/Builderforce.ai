import { describe, expect, it } from 'vitest';
import type { AppManifest } from '@seanhogg/builderforce-webcontainers-core/manifest';
import { planEnvironmentTree } from './childEnvironmentPlan';

const budget = { cpuMillis: 500, memoryMiB: 256, wallSeconds: 30, storageMiB: 8 };
const parent = { version: 1, resourceBudget: budget, children: { child: 'apps/task' },
  capabilities: { agents: { maxChildren: 2, maxDepth: 1, tools: ['env.fs.read'] }, 'child-runtimes': {} } } as const;
const child = { version: 1, resourceBudget: budget, services: { web: { runtime: 'node', command: 'node index.js', port: 8080 } } };
const files = (manifest: unknown) => ({
  'top.txt': 'parent', 'apps/task/index.js': 'child',
  'apps/task/.builderforce/builderforce.json': JSON.stringify(manifest),
});
const plan = (root: unknown, source = files(child)) => planEnvironmentTree(root as AppManifest, source, '42');

describe('nested environment admission', () => {
  it('mounts exactly the files beneath each authorized root', () => {
    const tree = plan(parent);
    expect(tree.files).toEqual({ 'top.txt': 'parent' });
    expect(tree.children[0]?.files).toEqual({ 'index.js': 'child', '.builderforce/builderforce.json': JSON.stringify(child) });
  });
  it('refuses undeclared capabilities, noncanonical roots and overlapping mounts', () => {
    expect(() => plan({ ...parent, capabilities: {} })).toThrow('child-runtimes');
    expect(() => plan({ ...parent, children: { child: '../apps' } })).toThrow('root');
    expect(() => plan({ ...parent, children: { child: 'apps', other: 'apps/task' } })).toThrow('overlapping');
  });
  it('checks total resources, agent privileges, depth and external network before boot', () => {
    expect(() => plan(parent, files({ ...child, resourceBudget: { ...budget, cpuMillis: 501 } }))).toThrow('cpuMillis');
    expect(() => plan(parent, files({ ...child, capabilities: { agents: { tools: ['env.run'] } } }))).toThrow();
    expect(() => plan(parent, files({ ...child, children: { grandchild: 'deeper' }, capabilities: { agents: {}, 'child-runtimes': {} } }))).toThrow('maxDepth');
    expect(() => plan(parent, files({ ...child, egress: ['https://outside.example'] }))).toThrow('privileges');
  });
});
