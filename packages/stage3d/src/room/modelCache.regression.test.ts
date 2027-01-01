import { afterEach, expect, it, vi } from 'vitest';
// The cache loads the reader on demand; loading it here keeps that load from outliving these cases.
import '../models/index';
import { holdModel, type ReadModelFile } from './modelCache';

afterEach(() => { vi.useRealTimers(); });

it('regression: a download is ended once nobody has wanted the model for a while, and not before', async () => {
  vi.useFakeTimers();
  const signals: (AbortSignal | undefined)[] = [];
  const readFile: ReadModelFile = (_url, signal) => {
    signals.push(signal);
    return new Promise(() => undefined);
  };
  const model = { url: 'https://files.example/slow.glb', format: 'glb' } as const;
  const first = holdModel(readFile, model);
  const second = holdModel(readFile, model);
  first.release();
  await vi.advanceTimersByTimeAsync(60_000);
  expect(signals.map((signal) => signal?.aborted)).toEqual([false]);
  second.release();
  await vi.advanceTimersByTimeAsync(60_000);
  expect(signals.map((signal) => signal?.aborted)).toEqual([true]);
  // Asked for again, it starts afresh.
  holdModel(readFile, model).release();
  expect(signals).toHaveLength(2);
});
