import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RepoGraphBuilder, type SerializedRepoGraph } from '@builderforce/code/graph';
import { REPO_GRAPH_BUILD_WAIT_MS, clearRepoGraphL1, getOrBuildRepoGraph } from './repoMapStore';

function graphOf(name: string): SerializedRepoGraph {
  const b = new RepoGraphBuilder();
  b.addFile(`src/${name}.ts`, `export function ${name}() {}\n`);
  return b.build();
}

describe('getOrBuildRepoGraph · a build that does not settle', () => {
  beforeEach(() => {
    clearRepoGraphL1();
    vi.useFakeTimers();
  });
  afterEach(() => { vi.useRealTimers(); });

  it('regression: a build left pending by a cancelled request is replaced once, after the build bound', async () => {
    const dead = vi.fn(() => new Promise<SerializedRepoGraph | null>(() => undefined));
    void getOrBuildRepoGraph({}, 'dead-build', dead);
    const graph = graphOf('own');
    const build = vi.fn(async () => graph);
    const waiters = Promise.all([1, 2, 3].map(() => getOrBuildRepoGraph({}, 'dead-build', build)));

    // A healthy build may take its full 20 s: it is not duplicated before the bound.
    await vi.advanceTimersByTimeAsync(REPO_GRAPH_BUILD_WAIT_MS - 1);
    expect(build).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(await waiters).toEqual([graph, graph, graph]);
    expect(build).toHaveBeenCalledTimes(1);
  });

  it('regression: a build that ends after its replacement stored does not overwrite it', async () => {
    const put = vi.fn(async (_key: string, _body: string) => undefined);
    const env = { UPLOADS: { get: vi.fn(async () => null), put } as unknown as R2Bucket };
    let finish!: (graph: SerializedRepoGraph) => void;
    const overdue = getOrBuildRepoGraph(env, 'late-build', () => new Promise((resolve) => { finish = resolve; }));
    const newer = graphOf('newer');
    const waiter = getOrBuildRepoGraph(env, 'late-build', async () => newer);
    await vi.advanceTimersByTimeAsync(REPO_GRAPH_BUILD_WAIT_MS);
    expect(await waiter).toBe(newer);

    const older = graphOf('older');
    finish(older);
    expect(await overdue).toBe(older);
    expect(put).toHaveBeenCalledTimes(1);
    expect(await getOrBuildRepoGraph(env, 'late-build', async () => null)).toBe(newer);
  });

  it('regression: a build that ends while its replacement runs stores nothing', async () => {
    const put = vi.fn(async (_key: string, _body: string) => undefined);
    const env = { UPLOADS: { get: vi.fn(async () => null), put } as unknown as R2Bucket };
    const finish: Array<(graph: SerializedRepoGraph) => void> = [];
    const build = () => new Promise<SerializedRepoGraph>((resolve) => { finish.push(resolve); });
    const overdue = getOrBuildRepoGraph(env, 'overlap', build);
    const replacement = getOrBuildRepoGraph(env, 'overlap', build);
    await vi.advanceTimersByTimeAsync(REPO_GRAPH_BUILD_WAIT_MS);
    expect(finish).toHaveLength(2);

    finish[0]!(graphOf('truncated'));
    await overdue;
    expect(put).not.toHaveBeenCalled();
    const newer = graphOf('newer');
    finish[1]!(newer);
    expect(await replacement).toBe(newer);
    expect(put).toHaveBeenCalledTimes(1);
    expect(await getOrBuildRepoGraph(env, 'overlap', async () => null)).toBe(newer);
  });

  it('regression: a built graph is served from L1 while its R2 write is still pending', async () => {
    const env = { UPLOADS: { get: vi.fn(async () => null), put: () => new Promise(() => undefined) } as unknown as R2Bucket };
    const graph = graphOf('hot');
    void getOrBuildRepoGraph(env, 'slow-write', async () => graph);
    await vi.advanceTimersByTimeAsync(0);
    const again = vi.fn(async () => null);
    expect(await getOrBuildRepoGraph(env, 'slow-write', again)).toBe(graph);
    expect(again).not.toHaveBeenCalled();
  });
});
