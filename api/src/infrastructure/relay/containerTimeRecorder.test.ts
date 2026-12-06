import { describe, expect, it, vi } from 'vitest';
import { billableMinutes, type ContainerSpan } from '../../application/runtime/containerMinutes';
import { CONTAINER_STARTED_AT_KEY, createContainerTimeRecorder } from './containerTimeRecorder';

function makeRecorder(opts: { sinkFails?: boolean; instance?: string | null } = {}) {
  const store = new Map<string, unknown>();
  const spans: ContainerSpan[] = [];
  const reportError = vi.fn();
  let now = 1_000_000;
  const recorder = createContainerTimeRecorder({
    storage: {
      get: async (key: string) => store.get(key),
      put: async (key: string, value: unknown) => { store.set(key, value); },
      delete: async (key: string) => store.delete(key),
    } as unknown as DurableObjectStorage,
    sink: {
      record: async (span) => {
        if (opts.sinkFails) throw new Error('ledger down');
        spans.push(span);
      },
    },
    kind: 'qa-runner',
    instance: () => (opts.instance === undefined ? 'qa-exec:7' : opts.instance),
    reportError,
    now: () => now,
  });
  return { recorder, store, spans, reportError, advance: (ms: number) => { now += ms; } };
}

describe('billableMinutes', () => {
  it('rounds up to whole minutes and bills a started container at least one', () => {
    expect(billableMinutes(0, 1)).toBe(1);
    expect(billableMinutes(0, 60_000)).toBe(1);
    expect(billableMinutes(0, 60_001)).toBe(2);
    expect(billableMinutes(0, 10 * 60_000)).toBe(10);
    expect(billableMinutes(5, 5)).toBe(1);
  });
});

describe('container time recorder', () => {
  it('records one span from start to stop, then forgets the start', async () => {
    const { recorder, store, spans, advance } = makeRecorder();

    await recorder.started();
    expect(store.get(CONTAINER_STARTED_AT_KEY)).toBe(1_000_000);
    advance(150_000);
    await recorder.stopped();

    expect(spans).toEqual([{ kind: 'qa-runner', instance: 'qa-exec:7', startedAtMs: 1_000_000, stoppedAtMs: 1_150_000, minutes: 3 }]);
    expect(store.has(CONTAINER_STARTED_AT_KEY)).toBe(false);
  });

  it('keeps the earliest start of an uninterrupted run (a second start is not a new span)', async () => {
    const { recorder, spans, advance } = makeRecorder();
    await recorder.started();
    advance(30_000);
    await recorder.started();
    advance(30_000);
    await recorder.stopped();
    expect(spans[0]).toMatchObject({ startedAtMs: 1_000_000, minutes: 1 });
  });

  it('a stop with no recorded start records nothing — under-counting is the safe error', async () => {
    const { recorder, spans, reportError } = makeRecorder();
    await recorder.stopped();
    expect(spans).toEqual([]);
    expect(reportError).not.toHaveBeenCalled();
  });

  it('regression: a failing sink is reported, never thrown into the container lifecycle, and does not re-bill the span later', async () => {
    const { recorder, store, spans, reportError, advance } = makeRecorder({ sinkFails: true });
    await recorder.started();
    advance(60_000);
    await expect(recorder.stopped()).resolves.toBeUndefined();

    expect(reportError).toHaveBeenCalledWith(expect.any(Error), expect.objectContaining({ operation: 'containerTime.stopped' }));
    expect(store.has(CONTAINER_STARTED_AT_KEY)).toBe(false);
    expect(spans).toEqual([]);
  });

  it('carries a null instance for an unnamed object', async () => {
    const { recorder, spans } = makeRecorder({ instance: null });
    await recorder.started();
    await recorder.stopped();
    expect(spans[0]!.instance).toBeNull();
  });
});
