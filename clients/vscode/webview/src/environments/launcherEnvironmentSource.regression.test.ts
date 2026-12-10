import { describe, expect, it, vi } from 'vitest';
import type { RunLogLine } from '@/lib/runTarget/runTarget';
import type { LauncherEnvironmentEntry } from '../../../src/panels/bridgeProtocol';
import { workspaceIdOf, evidenceOfWorkspace } from '@/lib/environments/environmentCaptureSections';
import { createLauncherEnvironmentSource, takeNewLines } from './launcherEnvironmentSource';

const line = (text: string, at: number, serviceId = 'web'): RunLogLine => ({ serviceId, text, at });

function entry(id: string): LauncherEnvironmentEntry {
  return { id, view: { id, name: id, environment: 'dev', tier: null, edges: [], issues: [], services: [], freshness: { updatedAt: 1 } } };
}

describe('regression: launcher environments are not browser runs', () => {
  it('names the launcher as its run target', () => {
    const source = createLauncherEnvironmentSource({ sync: vi.fn(), command: vi.fn(async () => undefined) });
    source.receive([entry('run-1')]);
    expect(source.list()[0]!.session.targetId).toBe('launcher');
  });

  it('keeps the launcher id out of projectId so no workspace build failure attaches to it', () => {
    const source = createLauncherEnvironmentSource({ sync: vi.fn(), command: vi.fn(async () => undefined) });
    source.receive([entry('local:7')]);
    const [live] = source.list();
    expect(live!.key).toBe('launcher:local:7');
    expect(live!.projectId).toBe('');
    expect(workspaceIdOf(live!.projectId)).toBeNull();
    const evidence = { failures: [{ workspaceId: 'local:7' }], gates: [] } as never;
    expect(evidenceOfWorkspace(evidence, live!.projectId).failures).toEqual([]);
  });
});

describe('regression: takeNewLines dedupes by position, not content', () => {
  it('keeps a repeated identical line with the same instant', () => {
    const cursor = { tail: [] as RunLogLine[] };
    expect(takeNewLines([line('tick', 5)], cursor)).toHaveLength(1);
    expect(takeNewLines([line('tick', 5), line('tick', 5)], cursor)).toHaveLength(1);
    expect(takeNewLines([line('tick', 5), line('tick', 5), line('tick', 5)], cursor)).toHaveLength(1);
  });

  it('returns nothing for an unchanged window', () => {
    const cursor = { tail: [] as RunLogLine[] };
    takeNewLines([line('a', 1), line('a', 1)], cursor);
    expect(takeNewLines([line('a', 1), line('a', 1)], cursor)).toEqual([]);
  });

  it('follows a window whose head fell off', () => {
    const cursor = { tail: [] as RunLogLine[] };
    takeNewLines([line('a', 1), line('b', 2)], cursor);
    expect(takeNewLines([line('b', 2), line('c', 3)], cursor).map((l) => l.text)).toEqual(['c']);
  });

  it('treats a window with no overlap as all new', () => {
    const cursor = { tail: [line('a', 1)] };
    expect(takeNewLines([line('z', 9)], cursor).map((l) => l.text)).toEqual(['z']);
  });
});
