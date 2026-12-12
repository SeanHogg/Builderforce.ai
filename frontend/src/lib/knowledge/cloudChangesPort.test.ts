import { describe, expect, it, vi } from 'vitest';
import type { ProjectFileChangeRow, ProjectFileChangesResult } from '@/lib/builderforceApi';
import type { TaskFileContent } from '@/lib/taskWorkspaceTypes';
import { POLL_IDLE_MS, POLL_RUNNING_MS, createCloudChangesPort, graphPath, type CloudChangesDeps } from './cloudChangesPort';

const row = (path: string, createdAt: string, extra: Partial<ProjectFileChangeRow> = {}): ProjectFileChangeRow =>
  ({ taskId: 4, path, change: 'modified', agent: 'coder', createdAt, ...extra });

const feed = (changes: ProjectFileChangeRow[], running = false): ProjectFileChangesResult => ({ changes, running });

/** Deps with a manual clock: timers queue until `tick()`, visibility is a toggle. */
function harness(initial: Array<ProjectFileChangesResult | Error> = []) {
  const queue: Array<ProjectFileChangesResult | Error> = [...initial];
  const timers: Array<{ id: number; run: () => void; ms: number }> = [];
  const visibilityListeners = new Set<() => void>();
  let nextId = 1;
  let visible = true;
  const deps = {
    fetchChanges: vi.fn(async () => {
      const next = queue.shift();
      if (next instanceof Error) throw next;
      return next ?? feed([]);
    }),
    fetchContent: vi.fn(async (): Promise<TaskFileContent> => ({ bound: true, path: '', current: 'a\nb', base: 'a\nc' })),
    openTab: vi.fn(),
    report: vi.fn(),
    isVisible: () => visible,
    onVisibilityChange: (listener: () => void) => { visibilityListeners.add(listener); return () => { visibilityListeners.delete(listener); }; },
    setTimer: (run: () => void, ms: number) => { const id = nextId++; timers.push({ id, run, ms }); return id; },
    clearTimer: (handle: unknown) => { const i = timers.findIndex((t) => t.id === handle); if (i >= 0) timers.splice(i, 1); },
  } satisfies CloudChangesDeps;
  return {
    deps,
    queue,
    timers,
    visibilityListeners,
    setVisible(v: boolean) { visible = v; for (const l of [...visibilityListeners]) l(); },
    /** Run the pending timer, then let its poll settle. */
    async tick() { const t = timers.shift(); t?.run(); await flush(); },
  };
}

const flush = async () => { for (let i = 0; i < 8; i += 1) await Promise.resolve(); };

describe('graphPath', () => {
  it('normalises to a posix path with no leading ./ or /', () => {
    expect(graphPath('./src/a.ts')).toBe('src/a.ts');
    expect(graphPath('/src/a.ts')).toBe('src/a.ts');
    expect(graphPath('src\\sub\\a.ts')).toBe('src/sub/a.ts');
  });
});

describe('createCloudChangesPort mapping', () => {
  it('maps change kinds, keeps one newest entry per path and carries agent, ticket and time', async () => {
    const h = harness([feed([
      row('./src/a.ts', '2026-01-01T00:00:00Z', { change: 'created', taskId: 1, agent: 'old' }),
      row('src/a.ts', '2026-01-02T00:00:00Z', { change: 'modified', taskId: 2, agent: 'new' }),
      row('/src/gone.ts', '2026-01-03T00:00:00Z', { change: 'deleted' }),
    ], true)]);
    const port = createCloudChangesPort(3, h.deps);
    port.subscribe(() => {});
    await flush();
    const set = port.current()!;
    expect(set.origin).toBe('cloudRuns');
    expect(set.running).toBe(true);
    expect(set.files.map((f) => [f.path, f.status])).toEqual([['src/gone.ts', 'deleted'], ['src/a.ts', 'modified']]);
    expect(set.files[1]).toMatchObject({ agent: 'new', ticketId: 2, at: '2026-01-02T00:00:00Z' });
    port.dispose();
  });

  it('maps created to added', async () => {
    const h = harness([feed([row('a.ts', '2026-01-01T00:00:00Z', { change: 'created' })])]);
    const port = createCloudChangesPort(3, h.deps);
    port.subscribe(() => {});
    await flush();
    expect(port.current()!.files[0]!.status).toBe('added');
    port.dispose();
  });
});

describe('createCloudChangesPort writes', () => {
  it('counts nothing on the baseline poll and one write per later poll that brings a newer change', async () => {
    const h = harness([
      feed([row('a.ts', '2026-01-01T00:00:00Z')], true),
      feed([row('a.ts', '2026-01-01T00:00:00Z')], true),
      feed([row('a.ts', '2026-01-02T00:00:00Z'), row('b.ts', '2026-01-01T00:00:00Z')], true),
    ]);
    const port = createCloudChangesPort(3, h.deps);
    port.subscribe(() => {});
    await flush();
    expect(port.current()!.writes).toBe(0);
    await h.tick();
    expect(port.current()!.writes).toBe(0);
    await h.tick();
    expect(port.current()!.writes).toBe(1);
    port.dispose();
  });

  it('notifies subscribers after each poll', async () => {
    const h = harness([feed([row('a.ts', '2026-01-01T00:00:00Z')])]);
    const port = createCloudChangesPort(3, h.deps);
    const listener = vi.fn();
    port.subscribe(listener);
    await flush();
    expect(listener).toHaveBeenCalledTimes(1);
    port.dispose();
  });
});

describe('createCloudChangesPort polling lifecycle', () => {
  it('does not poll with no subscribers, and polls at the running cadence while a run is in flight', async () => {
    const h = harness([feed([], true)]);
    const port = createCloudChangesPort(3, h.deps);
    expect(h.deps.fetchChanges).not.toHaveBeenCalled();
    expect(h.timers).toHaveLength(0);
    port.subscribe(() => {});
    await flush();
    expect(h.deps.fetchChanges).toHaveBeenCalledTimes(1);
    expect(h.timers.map((t) => t.ms)).toEqual([POLL_RUNNING_MS]);
    port.dispose();
  });

  it('polls at the idle cadence when nothing is running', async () => {
    const h = harness([feed([], false)]);
    const port = createCloudChangesPort(3, h.deps);
    port.subscribe(() => {});
    await flush();
    expect(h.timers.map((t) => t.ms)).toEqual([POLL_IDLE_MS]);
    port.dispose();
  });

  it('stops polling when the last subscriber leaves', async () => {
    const h = harness([feed([])]);
    const port = createCloudChangesPort(3, h.deps);
    const off = port.subscribe(() => {});
    await flush();
    expect(h.timers).toHaveLength(1);
    off();
    expect(h.timers).toHaveLength(0);
    expect(h.visibilityListeners.size).toBe(0);
  });

  it('pauses while the document is hidden and polls again when it is visible', async () => {
    const h = harness([feed([]), feed([])]);
    const port = createCloudChangesPort(3, h.deps);
    port.subscribe(() => {});
    await flush();
    h.setVisible(false);
    expect(h.timers).toHaveLength(0);
    expect(h.deps.fetchChanges).toHaveBeenCalledTimes(1);
    h.setVisible(true);
    await flush();
    expect(h.deps.fetchChanges).toHaveBeenCalledTimes(2);
    port.dispose();
  });

  it('does not start polling when subscribed while hidden', async () => {
    const h = harness([feed([])]);
    h.setVisible(false);
    const port = createCloudChangesPort(3, h.deps);
    port.subscribe(() => {});
    await flush();
    expect(h.deps.fetchChanges).not.toHaveBeenCalled();
    port.dispose();
  });

  it('keeps the last set and reports when a poll fails, then recovers', async () => {
    const boom = new Error('network');
    const h = harness([feed([row('a.ts', '2026-01-01T00:00:00Z')]), boom, feed([row('b.ts', '2026-01-03T00:00:00Z')])]);
    const port = createCloudChangesPort(3, h.deps);
    port.subscribe(() => {});
    await flush();
    const before = port.current();
    await h.tick();
    expect(port.current()).toBe(before);
    expect(h.deps.report).toHaveBeenCalledWith('cloud changes poll failed', boom, { projectId: 3 });
    expect(h.timers).toHaveLength(1);
    await h.tick();
    expect(port.current()!.files.map((f) => f.path)).toEqual(['b.ts']);
    port.dispose();
  });

  it('dispose stops everything', async () => {
    const h = harness([feed([])]);
    const port = createCloudChangesPort(3, h.deps);
    port.subscribe(() => {});
    await flush();
    port.dispose();
    expect(h.timers).toHaveLength(0);
    expect(h.visibilityListeners.size).toBe(0);
  });
});

describe('createCloudChangesPort readHunks / open', () => {
  async function ready() {
    const h = harness([feed([row('./src/a.ts', '2026-01-01T00:00:00Z', { taskId: 9 })])]);
    const port = createCloudChangesPort(3, h.deps);
    port.subscribe(() => {});
    await flush();
    return { h, port };
  }

  it('reads the newest change\'s ticket by its raw repo path, diffs base to current and records the line counts', async () => {
    const { h, port } = await ready();
    const hunks = await port.readHunks!('src/a.ts');
    expect(h.deps.fetchContent).toHaveBeenCalledWith(9, './src/a.ts');
    expect(hunks).toHaveLength(1);
    expect(hunks[0]!.rows.map((r) => r.kind)).toEqual(['context', 'del', 'add']);
    expect(port.current()!.files[0]).toMatchObject({ added: 1, removed: 1 });
    port.dispose();
  });

  it('returns no hunks for an unknown path or an unbound ticket', async () => {
    const { h, port } = await ready();
    expect(await port.readHunks!('nope.ts')).toEqual([]);
    h.deps.fetchContent.mockResolvedValueOnce({ bound: false, path: 'x', current: null, base: null });
    expect(await port.readHunks!('src/a.ts')).toEqual([]);
    port.dispose();
  });

  it('reports and returns no hunks when the content read fails', async () => {
    const { h, port } = await ready();
    const boom = new Error('403');
    h.deps.fetchContent.mockRejectedValueOnce(boom);
    expect(await port.readHunks!('src/a.ts')).toEqual([]);
    expect(h.deps.report).toHaveBeenCalledWith('cloud change hunks failed', boom, { projectId: 3, path: 'src/a.ts' });
    port.dispose();
  });

  it('opens the ticket\'s page in a new tab', async () => {
    const { h, port } = await ready();
    port.open!('src/a.ts');
    expect(h.deps.openTab).toHaveBeenCalledWith('/projects?tab=tasks&task=9');
    port.open!('missing.ts');
    expect(h.deps.openTab).toHaveBeenCalledTimes(1);
    port.dispose();
  });
});
