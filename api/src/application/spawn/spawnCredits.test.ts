import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  reserve: vi.fn(),
  debit: vi.fn(async () => true),
  credit: vi.fn(async () => true),
  balance: vi.fn(async () => 500),
  completeJson: vi.fn(),
  assertSpawnMember: vi.fn(async () => undefined),
}));

vi.mock('../credits/creditLedger', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../credits/creditLedger')>()),
  aiCreditsWallet: {
    reserve: mocks.reserve, debit: mocks.debit, credit: mocks.credit, balance: mocks.balance, statement: vi.fn(async () => []),
  },
}));
vi.mock('../llm/completeJson', () => ({ completeJson: mocks.completeJson, JSON_OBJECT_FORMAT: { type: 'json_object' } }));
vi.mock('./spawnMembership', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./spawnMembership')>()),
  assertSpawnMember: mocks.assertSpawnMember,
}));

import { runSpawnBuild } from './spawnBuild';
import { SpawnError } from './spawnErrors';
import { MIN_BUILD_CREDITS, SPAWN_CREDIT_PACKS, SPAWN_TRIAL_CREDITS, TYPICAL_BUILD_CREDITS } from './spawnCatalog';
import { spawnPackProduct } from './spawnPacks';
import { creditPackProduct } from '../credits/creditPackProduct';
import { aiCreditsWallet as realWallet, CREDIT_PACK_EXPIRY_MONTHS } from '../credits/creditLedger';

const ANSWER = {
  ok: true,
  value: { reply: 'Built it', refused: false, ops: [], next: [] },
  model: 'm',
  result: { usage: { promptTokens: 9_000, completionTokens: 3_000, totalTokens: 12_000 } },
};

beforeEach(() => {
  Object.values(mocks).forEach((fn) => fn.mockClear());
  mocks.reserve.mockResolvedValue({ ok: true, balance: 500 });
  mocks.completeJson.mockResolvedValue(ANSWER);
});

describe('Spawn spends the one AI-credit wallet', () => {
  it('regression: Spawn debits the same credit unit as every other paid call — it writes no debit of its own', async () => {
    const result = await runSpawnBuild({} as never, {} as never, { tenantId: 7, userId: 'u1', body: { prompt: 'a lava obby' } });
    // The model call's usage row is debited by the shared usage writer; a second debit here would double-charge.
    expect(mocks.debit).not.toHaveBeenCalled();
    expect(result.tokensUsed).toBe(12_000);
    expect(result.balance).toBe(500);
  });

  it('regression: the pre-call refusal is expressed in credits, against the shared wallet', async () => {
    mocks.reserve.mockResolvedValue({ ok: false, reason: 'insufficient_credit', balance: 0, required: MIN_BUILD_CREDITS });
    const error = await runSpawnBuild({} as never, {} as never, { tenantId: 7, userId: 'u1', body: { prompt: 'x' } }).catch((e) => e);
    expect(error).toBeInstanceOf(SpawnError);
    expect(error).toMatchObject({ status: 402, code: 'insufficient_credits' });
    expect(mocks.reserve).toHaveBeenCalledWith(expect.anything(), expect.anything(), 7, MIN_BUILD_CREDITS);
    expect(mocks.completeJson).not.toHaveBeenCalled();
  });

  it('regression: Spawn packs and the billing-page credit packs fill the same wallet, with the same expiry', () => {
    expect(spawnPackProduct.wallet).toBe(realWallet);
    expect(creditPackProduct.wallet).toBe(realWallet);
    expect(spawnPackProduct.expiryMonths).toBe(CREDIT_PACK_EXPIRY_MONTHS);
  });

  it('sells credits one to one with no bonus, and sizes a build and the trial in credits', () => {
    expect(SPAWN_CREDIT_PACKS.map((pack) => pack.credits)).toEqual([1_000, 2_000, 5_000, 10_000]);
    for (const pack of SPAWN_CREDIT_PACKS) expect(pack.credits).toBe(pack.cents / 1);
    expect(spawnPackProduct.packs(undefined, {} as never)).toEqual(
      SPAWN_CREDIT_PACKS.map((pack) => ({ id: pack.id, amountCents: pack.cents, units: pack.credits })),
    );
    expect(SPAWN_TRIAL_CREDITS / TYPICAL_BUILD_CREDITS).toBeGreaterThan(1);
    expect(MIN_BUILD_CREDITS).toBeLessThan(TYPICAL_BUILD_CREDITS);
  });
});
