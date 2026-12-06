import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  rows: [] as Array<{ id: number; domain: string }>,
  total: 0,
  limits: [] as number[],
  failLookups: 0,
  setState: vi.fn(),
  report: vi.fn(),
}));

vi.mock('../observability/caughtErrorReporter', () => ({ reportCaughtError: mocks.report }));
vi.mock('./publishers', () => ({ setPublisherState: mocks.setState }));
vi.mock('../../infrastructure/database/connection', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  buildDatabase: () => ({
    // Two shapes of select: the claim list (…where().limit(n)) and the count (…where() awaited).
    select: (cols: Record<string, unknown>) => ({
      from: () => ({
        where: () => {
          if ('n' in cols) return Promise.resolve([{ n: mocks.total }]);
          return {
            limit: async (n: number) => {
              if (n === 1 && mocks.failLookups > 0) { mocks.failLookups -= 1; throw new Error('lookup failed'); }
              // `limit(1)` is the per-claim lookup; only the claim-list limit is under test.
              if (n !== 1) mocks.limits.push(n);
              return mocks.rows.slice(0, n);
            },
          };
        },
      }),
    }),
  }),
}));

import { runPublisherDomainSweep } from './domainVerification';
import { BATCH_SIZES } from '../operations/batchSizes';

beforeEach(() => {
  vi.clearAllMocks();
  mocks.limits = [];
  mocks.rows = [];
  mocks.total = 0;
  mocks.failLookups = 0;
});

describe('publisher domain sweep batching', () => {
  it('regression: the sweep selects one row past an explicit batchSize and reports the rest as notReached', async () => {
    mocks.rows = [1, 2, 3, 4].map((id) => ({ id, domain: `d${id}.test` }));
    mocks.total = 4;
    // verifyPublisherDomain reads a tenant row through the same fake: no row => no_claim, no throw.
    const r = await runPublisherDomainSweep({} as never, { batchSize: 2 });
    expect(mocks.limits).toEqual([3]);
    expect(r.pending).toBe(2);
    expect(r.notReached).toBe(2);
  });

  it('regression: with no option the sweep defaults to the publisher-domains entry of BATCH_SIZES', async () => {
    await runPublisherDomainSweep({} as never);
    expect(mocks.limits).toEqual([BATCH_SIZES['publisher-domains'] + 1]);
  });

  it('regression: a throwing claim is reported and counted, the rest are checked', async () => {
    mocks.rows = [{ id: 1, domain: 'a.test' }, { id: 2, domain: 'b.test' }];
    // The per-claim lookup inside verifyPublisherDomain is the `limit(1)` select; fail its first call.
    mocks.failLookups = 1;
    const r = await runPublisherDomainSweep({} as never);
    expect(r.errors).toBe(1);
    expect(mocks.report).toHaveBeenCalledTimes(1);
    expect(mocks.report.mock.calls[0]![1]).toMatchObject({
      source: 'application/developer/domainVerification.ts',
      context: { tenantId: 1, domain: 'a.test' },
    });
  });
});
