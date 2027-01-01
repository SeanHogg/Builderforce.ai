/** The cached campaign is dropped by the sending side itself, once per batch, whoever runs the batch. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeDb } from '../../../../test/fakeDb';
import type { Env } from '../../../env';
import type { Db } from '../../../infrastructure/database/connection';

vi.mock('../campaignTransports', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../campaignTransports')>()),
  resolveCampaignSender: vi.fn(),
}));
vi.mock('../../../infrastructure/cache/readThroughCache', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../infrastructure/cache/readThroughCache')>()),
  invalidateCached: vi.fn(async () => undefined),
}));

import { invalidateCached } from '../../../infrastructure/cache/readThroughCache';
import { resolveCampaignSender } from '../campaignTransports';
import { campaignCacheKey } from '../marketingCacheKeys';
import { runCampaignBatch } from './send';
import { startCampaign } from './start';

const env = {} as Env;
const campaign = {
  id: 1, status: 'sending', subject: 'Hello', bodyHtml: '<p>Hi</p>', bodyText: '', audienceId: 11, channel: 'email',
  transport: 'platform', fromName: '', fromNumber: null, sent: 0,
};
const recipient = (id: number) => ({ id, email: `r${id}@x.com`, phone: null, trackToken: `t${id}`, attempts: 0, name: '', attributes: {} });
const batch = (db: ReturnType<typeof fakeDb>) => runCampaignBatch(env, db as unknown as Db, 7, 1, { trackingOrigin: 'https://x.test' });
const dropped = () => vi.mocked(invalidateCached).mock.calls.map(([, key]) => key).filter((key) => key === campaignCacheKey(7, 1));

beforeEach(() => {
  vi.mocked(invalidateCached).mockClear();
  vi.mocked(resolveCampaignSender).mockResolvedValue({
    ok: true, sender: { transport: 'platform', channel: 'email', fromLabel: 'Acme', send: vi.fn(async () => ({})) },
  } as never);
});

describe('regression: the cached campaign follows its send', () => {
  it('a batch of several recipients drops it once', async () => {
    const db = fakeDb([
      [campaign], [], [recipient(1), recipient(2)], [],
      [{ id: 1 }], [{ id: 1 }], [{ id: 2 }], [{ id: 2 }],
      [{ remaining: 0, queuedLeft: 0 }], [{ status: 'sent' }],
    ]);
    expect(await batch(db)).toMatchObject({ sent: 2, status: 'sent' });
    expect(dropped()).toHaveLength(1);
  });

  it('a campaign that fails as a whole drops it', async () => {
    vi.mocked(resolveCampaignSender).mockResolvedValue({ ok: false, error: 'revoked' } as never);
    expect(await batch(fakeDb([[campaign], [], [], []]))).toMatchObject({ status: 'failed' });
    expect(dropped()).toHaveLength(1);
  });

  it('a start drops it', async () => {
    const db = fakeDb([
      [{ ...campaign, status: 'draft' }], [{ email: 'r1@x.com', phone: null, phoneStatus: null }], [], [], [{ id: 1, status: 'sending' }],
    ]);
    expect(await startCampaign(env, db as unknown as Db, 7, 1)).toMatchObject({ ok: true });
    expect(dropped()).toHaveLength(1);
  });
});
