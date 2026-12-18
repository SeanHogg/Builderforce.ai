// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';

// The door loads the reporter lazily; mocking it keeps the report off the network and observable.
const recordedFailure = vi.hoisted(() => vi.fn((_what: string, fallback: unknown) => () => fallback));
vi.mock('./reportError', () => ({ recordedFailure }));

import { writeLocal, writeLocalReported } from './storage';

const writeReportsFor = (key: string) =>
  recordedFailure.mock.calls.filter(([what]) => what.startsWith('Writing') && what.includes(`"${key}"`));

describe('storage door: refused writes', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    recordedFailure.mockClear();
  });

  it('writeLocalReported returns false and reports a refused write once per key', async () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });

    expect(writeLocalReported('reported-key', 'v')).toBe(false);
    expect(writeLocalReported('reported-key', 'v')).toBe(false);

    await vi.waitFor(() => expect(writeReportsFor('reported-key')).toHaveLength(1));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(writeReportsFor('reported-key')).toHaveLength(1);
  });

  it('writeLocal keeps its contract: false on a refused write, reported by the caller that checks it, not here', async () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });

    expect(writeLocal('plain-key', 'v')).toBe(false);

    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(writeReportsFor('plain-key')).toHaveLength(0);
  });

  it('writeLocalReported stores the value and reports nothing when storage works', async () => {
    expect(writeLocalReported('working-key', 'stored')).toBe(true);
    expect(window.localStorage.getItem('working-key')).toBe('stored');
    window.localStorage.removeItem('working-key');

    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(recordedFailure).not.toHaveBeenCalled();
  });
});
