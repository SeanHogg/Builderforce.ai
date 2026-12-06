import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ grantCredits: vi.fn(async () => true) }));

vi.mock('../credits/creditLedger', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../credits/creditLedger')>()),
  grantCredits: mocks.grantCredits,
}));

import { grantAiCredits } from './aiCredits';
import { redeemedTokensToCredits } from '../credits/creditLedger';

const db = {} as never;
const env = {} as never;

beforeEach(() => mocks.grantCredits.mockClear().mockResolvedValue(true));

describe('grantAiCredits (the points-redemption path)', () => {
  it('regression: a redemption grants credits converted from the SKU token size, under the redemption reference', async () => {
    const applied = await grantAiCredits(db, env, {
      tenantId: 7, tokens: 100_000, reference: 'redeem:12', memo: 'Redeemed — 100K AI tokens', metadata: { skuId: 'ai_tokens_100k' },
    });
    expect(applied).toBe(true);
    expect(mocks.grantCredits).toHaveBeenCalledWith(db, env, expect.objectContaining({
      tenantId: 7, credits: redeemedTokensToCredits(100_000), reference: 'redeem:12', memo: 'Redeemed — 100K AI tokens',
      metadata: expect.objectContaining({ skuId: 'ai_tokens_100k', kind: 'points', tokens: 100_000 }),
    }));
    expect(redeemedTokensToCredits(100_000)).toBe(100);
  });

  it('returns false for a redemption already granted (replay)', async () => {
    mocks.grantCredits.mockResolvedValue(false);
    expect(await grantAiCredits(db, env, { tenantId: 7, tokens: 500_000, reference: 'redeem:12', memo: 'm' })).toBe(false);
  });

  it('grants nothing for a zero-token SKU', async () => {
    expect(await grantAiCredits(db, env, { tenantId: 7, tokens: 0, reference: 'redeem:13', memo: 'm' })).toBe(false);
    expect(mocks.grantCredits).not.toHaveBeenCalled();
  });
});
