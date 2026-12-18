import { describe, expect, it, vi } from 'vitest';

vi.mock('../../infrastructure/database/uniqueViolation', () => ({
  isUniqueViolation: (e: unknown) => (e as { code?: string })?.code === '23505',
}));

import { withKeyAllocation } from './taskKeyAllocation';

const clash = () => Object.assign(new Error('duplicate key'), { code: '23505' });

describe('withKeyAllocation (extracted from TaskService, round 5 L8)', () => {
  it('regression: retries a lost key race with a re-read, strictly higher sequence', async () => {
    const seen: number[] = [];
    const out = await withKeyAllocation(async () => 10, async (seq) => {
      seen.push(seq);
      if (seen.length < 3) throw clash();
      return seq;
    });
    expect(out).toBe(12);
    expect(seen).toEqual([10, 11, 12]);
  });

  it('regression: inside a transaction each attempt runs in its own savepoint, so the retry after a unique violation succeeds', async () => {
    // A fake transaction: a failed statement aborts it, unless the attempt sat in a savepoint that rolled back.
    let aborted = false;
    const log: string[] = [];
    const attempt = async <R>(work: () => Promise<R>): Promise<R> => {
      log.push('savepoint');
      try {
        return await work();
      } catch (e) {
        log.push('rollback to savepoint');
        aborted = false;
        throw e;
      }
    };
    let calls = 0;
    const out = await withKeyAllocation(async () => 20, async (seq) => {
      if (aborted) throw new Error('current transaction is aborted');
      if (++calls === 1) { aborted = true; throw clash(); }
      return seq;
    }, attempt);
    expect(out).toBe(21);
    expect(log).toEqual(['savepoint', 'rollback to savepoint', 'savepoint']);
  });

  it('without a savepoint wrapper (non-transactional callers) the attempt runs directly, as before', async () => {
    const run = vi.fn(async (seq: number) => seq);
    await expect(withKeyAllocation(async () => 3, run)).resolves.toBe(3);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('gives up after five attempts, and never retries another error', async () => {
    const always = vi.fn(async () => { throw clash(); });
    await expect(withKeyAllocation(async () => 0, always)).rejects.toThrow('duplicate key');
    expect(always).toHaveBeenCalledTimes(5);
    const other = vi.fn(async () => { throw new Error('boom'); });
    await expect(withKeyAllocation(async () => 0, other)).rejects.toThrow('boom');
    expect(other).toHaveBeenCalledTimes(1);
  });
});
