import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeDb } from '../../../test/fakeDb';
import type { Db } from '../../infrastructure/database/connection';
import { reportCaughtError } from '../observability/caughtErrorReporter';
import { BATCH_SIZES } from '../operations/batchSizes';
import { runRunOutcomeLabelSweep, tenantsWithRecentRuns } from './runOutcomeLabelSweep';

vi.mock('../observability/caughtErrorReporter', () => ({ reportCaughtError: vi.fn() }));

const now = new Date('2026-10-18T00:00:00.000Z');
const since = new Date('2026-06-01T00:00:00.000Z');

beforeEach(() => vi.mocked(reportCaughtError).mockClear());

describe('tenant window size', () => {
  it('regression: tenantsWithRecentRuns defaults its window to BATCH_SIZES["run-outcome-labels"]', async () => {
    const ids = Array.from({ length: BATCH_SIZES['run-outcome-labels'] + 5 }, (_, i) => ({ tenantId: i + 1 }));
    const window = await tenantsWithRecentRuns(fakeDb([ids]) as unknown as Db, since, now);
    expect(window).toHaveLength(BATCH_SIZES['run-outcome-labels']);
  });

  it('regression: runRunOutcomeLabelSweep honours an explicit batchSize for the tenant window', async () => {
    const db = fakeDb([[], [{ tenantId: 1 }, { tenantId: 2 }, { tenantId: 3 }]]);
    const result = await runRunOutcomeLabelSweep(db as unknown as Db, now, { batchSize: 1 });
    expect(result.tenants).toBe(1);
  });
});

describe('per-tenant isolation', () => {
  it('regression: runRunOutcomeLabelSweep reports a throwing tenant pass and still processes the next tenant', async () => {
    const db = fakeDb([
      [],                                              // no censored labels due
      [{ tenantId: 7 }, { tenantId: 8 }],              // tenants with recent runs
      new Error('candidate read blew up'),             // tenant 7: candidate keys
      [],                                              // tenant 8: candidate keys (none)
    ]);

    const result = await runRunOutcomeLabelSweep(db as unknown as Db, now);

    expect(result).toMatchObject({ tenants: 2, runs: 0, labelled: 0 });
    expect(reportCaughtError).toHaveBeenCalledTimes(1);
    expect(vi.mocked(reportCaughtError).mock.calls[0]![1]).toMatchObject({
      source: 'application/runOutcomes/runOutcomeLabelSweep.ts',
      operation: 'runRunOutcomeLabelSweep',
      context: { logMessage: '[run-outcome-labels] tenant pass failed', details: { tenantId: 7 } },
    });
    // Tenant 8 was still reached: its candidate-keys read was issued.
    expect(db.calls.filter((c) => c.kind === 'select')).toHaveLength(4);
  });
});
