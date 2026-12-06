import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Env } from '../../env';

const { reportCaughtError, syncRealizationVerdict } = vi.hoisted(() => ({
  reportCaughtError: vi.fn(),
  syncRealizationVerdict: vi.fn(),
}));

vi.mock('../observability/caughtErrorReporter', () => ({ reportCaughtError }));
vi.mock('./realizationVerdict', () => ({ syncRealizationVerdict }));

import { runProofVerdictSweep } from './proofVerdictSweep';

const dbWithRows = (rows: Array<{ id: string; tenantId: number }>) => {
  const chain: Record<string, unknown> = {};
  for (const m of ['select', 'from', 'where', 'orderBy']) chain[m] = () => chain;
  chain.limit = async () => rows;
  return chain as never;
};

beforeEach(() => vi.clearAllMocks());

describe('runProofVerdictSweep per-proof isolation', () => {
  it('regression: runProofVerdictSweep isolates a throwing proof, counts it failed and reports it, the rest are graded', async () => {
    syncRealizationVerdict
      .mockRejectedValueOnce(new Error('boom'))
      .mockResolvedValueOnce({ verdict: 'met' })
      .mockResolvedValueOnce({ verdict: 'pending' });
    const rows = [{ id: 'a', tenantId: 1 }, { id: 'b', tenantId: 1 }, { id: 'c', tenantId: 2 }];
    const result = await runProofVerdictSweep({} as Env, dbWithRows(rows));
    expect(result).toEqual({ checked: 3, graded: 1, failed: 1 });
    expect(reportCaughtError).toHaveBeenCalledTimes(1);
    expect(reportCaughtError.mock.calls[0]![1]).toMatchObject({ operation: 'sync', context: { realizationId: 'a' } });
  });
});
