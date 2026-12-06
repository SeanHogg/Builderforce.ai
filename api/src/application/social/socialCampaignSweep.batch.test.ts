import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Env } from '../../env';

const { reportCaughtError, runSocialCampaignBatch } = vi.hoisted(() => ({
  reportCaughtError: vi.fn(),
  runSocialCampaignBatch: vi.fn(),
}));

vi.mock('../observability/caughtErrorReporter', () => ({ reportCaughtError }));
vi.mock('./socialCampaignService', () => ({ runSocialCampaignBatch }));

import { runSocialCampaignSweep } from './socialCampaignSweep';

/** A db whose due-campaign select resolves `rows` whatever the chain. */
const dbWithDue = (rows: Array<{ id: number; tenantId: number }>) => {
  const chain: Record<string, unknown> = {};
  for (const m of ['select', 'from', 'where', 'orderBy']) chain[m] = () => chain;
  chain.limit = async () => rows;
  return chain as never;
};

beforeEach(() => vi.clearAllMocks());

describe('runSocialCampaignSweep per-campaign isolation', () => {
  it('regression: runSocialCampaignSweep isolates a throwing campaign and reports it, the rest are advanced', async () => {
    runSocialCampaignBatch
      .mockRejectedValueOnce(new Error('boom'))
      .mockResolvedValueOnce({ published: 2, failed: 1 });
    const result = await runSocialCampaignSweep({} as Env, dbWithDue([{ id: 1, tenantId: 10 }, { id: 2, tenantId: 20 }]));
    expect(result).toEqual({ campaigns: 2, published: 2, failed: 1 });
    expect(reportCaughtError).toHaveBeenCalledTimes(1);
    expect(reportCaughtError.mock.calls[0]![1]).toMatchObject({ operation: 'runSocialCampaignSweep', context: { campaignId: 1 } });
  });
});
