import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  settle: vi.fn(),
  refundReplayPackOrder: vi.fn(),
}));

vi.mock('../commerce/replayPackSettlement', () => ({
  REPLAY_PACK_ORDER_PREFIX: 'RP-',
  refundReplayPackOrder: mocks.refundReplayPackOrder,
}));
// Each product's settler is `prepaidPackSettler(product)`; the real one is covered by `prepaidPacks.test.ts`.
vi.mock('./prepaidPackProducts', () => ({
  PREPAID_PACK_PRODUCTS: [{ kind: 'comms_topup' }, { kind: 'spawn_tokens' }, { kind: 'replay_pack' }],
}));
vi.mock('./prepaidPacks', () => ({
  prepaidPackSettler: (product: { kind: string }) =>
    (db: unknown, env: unknown, settlement: unknown) => mocks.settle(product.kind, db, env, settlement),
}));

import { oneOffSettlerFor } from './purchaseRegistry';
import { orderRefunderFor } from './orderRefunders';

const REPLAY_PACK_KIND = 'replay_pack';
const db = {} as never;
const env = {} as never;

beforeEach(() => {
  mocks.settle.mockReset();
  mocks.refundReplayPackOrder.mockReset();
});

describe('purchase registry — wallet packs', () => {
  it.each(['comms_topup', 'spawn_tokens', REPLAY_PACK_KIND])('registers a one-off settler for %s that delegates to the pack flow', async (kind) => {
    const settler = oneOffSettlerFor(kind);
    expect(settler).not.toBeNull();
    mocks.settle.mockResolvedValue(true);
    const settlement = { checkoutSessionId: 'cs_1', tenantId: 7, metadata: { packId: 'p10k' } };
    await expect(settler!(db, env, settlement)).resolves.toBe(true);
    expect(mocks.settle).toHaveBeenCalledWith(kind, db, env, settlement);
  });

  it('passes an unretryable null straight through', async () => {
    mocks.settle.mockResolvedValue(null);
    await expect(oneOffSettlerFor(REPLAY_PACK_KIND)!(db, env, { checkoutSessionId: 'cs_2', metadata: {} })).resolves.toBeNull();
  });

  it('routes an RP- order to the pack refunder, and leaves marketplace orders alone', async () => {
    const refunder = orderRefunderFor('RP-cs1234');
    expect(refunder).not.toBeNull();
    mocks.refundReplayPackOrder.mockResolvedValue({ refundedCents: 4_000 });
    await expect(refunder!(db, env, { tenantId: 7, orderId: 11, actorRef: 'u1' })).resolves.toEqual({ refundedCents: 4_000 });
    expect(mocks.refundReplayPackOrder).toHaveBeenCalledWith(db, env, { tenantId: 7, orderId: 11, actorRef: 'u1' });

    expect(orderRefunderFor('MP-ABC-1234')).toBeNull();
    expect(orderRefunderFor(null)).toBeNull();
    expect(orderRefunderFor('')).toBeNull();
  });

  it('keeps the kinds that settle only on their redirect unregistered', () => {
    expect(oneOffSettlerFor('no_such_kind')).toBeNull();
    expect(oneOffSettlerFor(undefined)).toBeNull();
  });
});
