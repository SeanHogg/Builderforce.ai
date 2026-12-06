/**
 * Refunding a recording pack (settling one is the shared pack flow — see
 * `billing/prepaidPacks.test.ts`). The wallet and the trace are mocked; the db is a
 * tiny fake that records the order writes.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';

const mocks = vi.hoisted(() => ({
  refundReplayCredits: vi.fn(),
  remainingOfGrant: vi.fn(),
  replayWalletSnapshot: vi.fn(),
  recordReplayTrace: vi.fn(async () => undefined),
  registerObject: vi.fn(async () => undefined),
}));

vi.mock('./replayWallet', () => ({
  refundReplayCredits: mocks.refundReplayCredits,
  replayWallet: { remainingOfGrant: mocks.remainingOfGrant },
  replayWalletSnapshot: mocks.replayWalletSnapshot,
}));
vi.mock('../replay/replayTrace', () => ({
  recordReplayTrace: mocks.recordReplayTrace,
  REPLAY_TRACE_VERBS: { paymentRefunded: 'replay.payment.refunded' },
}));
vi.mock('../kernel/ObjectRegistry', () => ({ registerObject: mocks.registerObject }));

import { refundReplayPack } from './replayPackSettlement';

/** Selects answer from a queue (order lookups); updates are recorded. */
function fakeDb(selectAnswers: unknown[][]) {
  const updates: Array<Record<string, unknown>> = [];
  const db = {
    select: () => {
      const chain = { from: () => chain, where: () => chain, limit: async () => selectAnswers.shift() ?? [] };
      return chain;
    },
    update: () => ({ set: (patch: Record<string, unknown>) => ({ where: async () => { updates.push(patch); } }) }),
  };
  return { db: db as unknown as Db, updates };
}

const env = {} as Env;

beforeEach(() => {
  for (const fn of Object.values(mocks)) fn.mockReset();
  mocks.recordReplayTrace.mockResolvedValue(undefined);
  mocks.replayWalletSnapshot.mockResolvedValue({ credits: 10_000, freeUsed: 0, freeRemaining: 5_000, period: '2026-10' });
});

describe('refundReplayPack', () => {
  it('claws back only the unused remainder and marks the order refunded', async () => {
    const { db, updates } = fakeDb([[{ id: 9, status: 'paid', totalCents: 4_000 }]]);
    mocks.remainingOfGrant.mockResolvedValue(6_500);
    mocks.refundReplayCredits.mockResolvedValue(true);

    const result = await refundReplayPack(db, env, { tenantId: 7, checkoutSessionId: 'cs_live_1', actorId: 'u1' });

    expect(mocks.remainingOfGrant).toHaveBeenCalledWith(db, 7, 'replay-pack:cs_live_1', expect.any(Date));
    expect(mocks.refundReplayCredits).toHaveBeenCalledWith(db, env, expect.objectContaining({
      tenantId: 7, units: 6_500, reference: 'replay-pack-refund:cs_live_1',
    }));
    expect(updates[0]).toMatchObject({ status: 'refunded' });
    expect(result).toEqual({ refunded: true, unitsReturned: 6_500, credits: 10_000, refundedCents: 4_000 });
    expect(mocks.recordReplayTrace).toHaveBeenCalledWith(env, db, expect.objectContaining({
      verb: 'replay.payment.refunded', actorId: 'u1',
    }));
  });

  it('regression: an expired or fully spent pack has nothing to claw back but is still marked refunded', async () => {
    const { db, updates } = fakeDb([[{ id: 9, status: 'paid', totalCents: 4_000 }]]);
    mocks.remainingOfGrant.mockResolvedValue(0);
    const result = await refundReplayPack(db, env, { tenantId: 7, checkoutSessionId: 'cs_live_1' });
    expect(mocks.refundReplayCredits).not.toHaveBeenCalled();
    expect(updates[0]).toMatchObject({ status: 'refunded' });
    expect(result).toMatchObject({ refunded: true, unitsReturned: 0 });
  });

  it('404s an unknown purchase', async () => {
    const { db } = fakeDb([[]]);
    await expect(refundReplayPack(db, env, { tenantId: 7, checkoutSessionId: 'cs_none' })).rejects.toMatchObject({ status: 404 });
  });
});
