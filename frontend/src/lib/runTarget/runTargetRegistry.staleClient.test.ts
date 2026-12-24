import { beforeEach, describe, expect, it, vi } from 'vitest';
import { closedLogStream, type RunContext, type RunStart, type RunTarget, type TargetRunSession } from './runTarget';

const recovery = vi.hoisted(() => ({ recovered: [] as unknown[] }));

// The ONE chunk recovery, observed: the real predicate decides, the reload itself is not run in a test.
vi.mock('@/lib/chunkErrorRecovery', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/chunkErrorRecovery')>();
  return {
    ...actual,
    recoverIfChunkLoadError: (error: unknown) => {
      if (!actual.isChunkLoadError(error)) return false;
      recovery.recovered.push(error);
      return true;
    },
  };
});

const { startRun } = await import('./runTargetRegistry');
const { staleClientDecline } = await import('./staleClient');

const context: RunContext = { projectId: '7', loadFiles: async () => ({ files: { 'package.json': '{}' }, unreadable: [] }) };

const session = (): TargetRunSession => ({
  targetId: 'container',
  services: () => [],
  url: () => undefined,
  logs: () => closedLogStream(),
  restart: async () => undefined,
  stop: async () => undefined,
  onState: () => () => undefined,
});

const target = (id: RunTarget['id'], start: () => Promise<RunStart>): RunTarget => ({
  id, startsOn: 'attach', accepts: () => ({ ok: true }), start: vi.fn(start),
});

beforeEach(() => { recovery.recovered = []; });

describe('a stale chunk on run start', () => {
  it('regression: a chunk-load failure on run start goes to chunk recovery, not a runtimeUnavailable decline', async () => {
    const chunk = Object.assign(new Error('Loading chunk 70246 failed.'), { name: 'ChunkLoadError' });
    const browser = target('browser', async () => { throw chunk; });
    const container = target('container', async () => ({ ok: true, session: session() }));
    const outcome = await startRun(null, context, { targets: [browser, container] });
    expect(outcome).toEqual({ ok: false, declined: [{ targetId: 'browser', code: 'staleClient', detail: 'Loading chunk 70246 failed.' }] });
    expect(recovery.recovered).toEqual([chunk]);
    // The next target would load from the same stale build: it is not tried.
    expect(container.start).not.toHaveBeenCalled();
  });

  it('any other throw is still a runtimeUnavailable decline, and no recovery starts', async () => {
    const browser = target('browser', async () => { throw new Error('relay unreachable'); });
    const outcome = await startRun(null, context, { targets: [browser] });
    expect(outcome.declined).toEqual([{ targetId: 'browser', code: 'runtimeUnavailable', detail: 'relay unreachable' }]);
    expect(recovery.recovered).toEqual([]);
  });
});

describe('staleClientDecline', () => {
  it('answers the staleClient decline for a chunk failure (recovery started) and null otherwise', () => {
    expect(staleClientDecline(new Error('Failed to fetch dynamically imported module: /_next/static/chunks/a.js')))
      .toEqual({ code: 'staleClient', detail: 'Failed to fetch dynamically imported module: /_next/static/chunks/a.js' });
    expect(recovery.recovered).toHaveLength(1);
    expect(staleClientDecline(new Error('boom'))).toBeNull();
    expect(recovery.recovered).toHaveLength(1);
  });
});
