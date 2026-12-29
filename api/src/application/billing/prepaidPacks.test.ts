/**
 * The shared pack flow (start / complete / webhook settler) against a synthetic product,
 * and the regressions that matter most: comms, Spawn and replay top-ups still credit the
 * SAME amounts, under the SAME ledger references, through it. The processor is mocked
 * (`buildPaymentProvider`); the database is `fakeDb`.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeDb } from '../../../test/fakeDb';
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';
import type { PrepaidBalance } from '../kernel/prepaidBalance';

const mocks = vi.hoisted(() => ({
  createOneTimeCheckoutSession: vi.fn(),
  retrieveCheckoutSession: vi.fn(),
  recordReplayTrace: vi.fn(async () => undefined),
  registerObject: vi.fn(async () => undefined),
}));

vi.mock('../../infrastructure/payment', () => ({
  buildPaymentProvider: () => ({
    createOneTimeCheckoutSession: mocks.createOneTimeCheckoutSession,
    retrieveCheckoutSession: mocks.retrieveCheckoutSession,
  }),
}));
vi.mock('../../infrastructure/cache/readThroughCache', () => ({
  getOrSetCached: async (_env: unknown, _key: string, load: () => Promise<unknown>) => load(),
  invalidateCached: vi.fn(async () => undefined),
}));
vi.mock('../replay/replayTrace', () => ({
  recordReplayTrace: mocks.recordReplayTrace,
  REPLAY_TRACE_VERBS: {
    checkoutStarted: 'replay.checkout.started',
    checkoutSessionCreated: 'replay.checkout.session_created',
    paymentCompleted: 'replay.payment.completed',
    creditsAdded: 'replay.credits.added',
  },
}));
vi.mock('../kernel/ObjectRegistry', () => ({ registerObject: mocks.registerObject }));

import { completePrepaidPack, prepaidPackSettler, startPrepaidPack } from './prepaidPacks';
import { PrepaidPackError, type PrepaidPackProduct } from './prepaidPackProduct';
import { commsPackProduct } from '../phone/commsPacks';
import { spawnPackProduct } from '../spawn/spawnPacks';
import { replayPackProduct } from '../commerce/replayPackProduct';

const env = { STRIPE_SECRET_KEY: 'sk_test', APP_URL: 'https://app.example.com' } as unknown as Env;
const noStripe = { APP_URL: 'https://app.example.com' } as unknown as Env;
const dbOf = (results: unknown[][] = []) => fakeDb(results) as unknown as Db & ReturnType<typeof fakeDb>;
const aggregate = (total: string) => [{ total, expiring: '0', holds: '0' }];

/** A wallet whose credit is idempotent on `reference`, like the ledger's unique index. */
function fakeWallet() {
  const seen = new Set<string>();
  const credit = vi.fn(async (_db: unknown, _env: unknown, input: { reference: string }) => {
    if (seen.has(input.reference)) return false;
    seen.add(input.reference);
    return true;
  });
  return { credit, wallet: { credit, balance: vi.fn(async () => 777) } as unknown as PrepaidBalance };
}

function product(overrides: Partial<PrepaidPackProduct> = {}) {
  const { credit, wallet } = fakeWallet();
  const entry: PrepaidPackProduct = {
    kind: 'test_pack',
    wallet,
    packs: () => [{ id: 'a', amountCents: 1000, units: 5000 }],
    expiryMonths: 12,
    grantKind: 'pack',
    paymentsUnavailableStatus: 400,
    wording: {
      wrongKind: 'not a test pack', notYours: 'someone else', packMissing: 'no such pack',
      packGone: 'pack retired', notCovered: 'short payment',
    },
    productName: (pack) => `Test ${pack.units}`,
    memo: (pack) => `Test memo ${pack.id}`,
    returnUrls: (_env, ctx) => ({ successUrl: `${ctx.appUrl}/ok?s={CHECKOUT_SESSION_ID}`, cancelUrl: `${ctx.appUrl}/no` }),
    checkoutKey: (tenantId, packId) => `test:${tenantId}:${packId}`,
    keyDaily: true,
    creditReference: ({ paymentRef }) => `test:credit:${paymentRef}`,
    ...overrides,
  };
  return { entry, credit };
}

const paid = (metadata: Record<string, string>, amountTotalCents = 1000) => ({
  id: 'cs_1', paymentStatus: 'paid', paymentIntentId: 'pi_1', amountTotalCents, customerEmail: null, metadata,
});
const signed = { purchaseKind: 'test_pack', tenantId: '7', packId: 'a' };

beforeEach(() => {
  mocks.createOneTimeCheckoutSession.mockReset().mockResolvedValue({ checkoutUrl: 'https://pay/cs_1', sessionId: 'cs_1' });
  mocks.retrieveCheckoutSession.mockReset();
  mocks.recordReplayTrace.mockClear();
});

describe('startPrepaidPack', () => {
  it('opens a hosted checkout for the pack with signed metadata and the product\'s return URLs', async () => {
    const { entry } = product();
    const result = await startPrepaidPack(dbOf(), env, entry, {
      tenantId: 7, userId: 'u1', packId: 'a', billingEmail: 'b@x.co', appUrl: 'https://app.example.com', now: new Date('2026-12-06T10:00:00Z'),
    });
    expect(result).toEqual({ checkoutUrl: 'https://pay/cs_1', sessionId: 'cs_1' });
    expect(mocks.createOneTimeCheckoutSession).toHaveBeenCalledWith({
      amountCents: 1000,
      currency: 'USD',
      productName: 'Test 5000',
      billingEmail: 'b@x.co',
      successUrl: 'https://app.example.com/ok?s={CHECKOUT_SESSION_ID}',
      cancelUrl: 'https://app.example.com/no',
      metadata: { purchaseKind: 'test_pack', tenantId: '7', packId: 'a', amountCents: '1000' },
      idempotencyKey: 'test:7:a:2026-12-06',
    });
  });

  it('404s an unknown pack before any session is opened', async () => {
    const { entry } = product();
    await expect(startPrepaidPack(dbOf(), env, entry, { tenantId: 7, userId: 'u1', packId: 'zzz', appUrl: 'x' }))
      .rejects.toMatchObject({ status: 404, code: 'pack_not_found', message: 'no such pack' });
    expect(mocks.createOneTimeCheckoutSession).not.toHaveBeenCalled();
  });

  it('refuses with the product\'s own status when payments are not configured', async () => {
    const unavailable = (status: 400 | 503) => startPrepaidPack(dbOf(), noStripe, product({ paymentsUnavailableStatus: status }).entry, {
      tenantId: 7, userId: 'u1', packId: 'a', appUrl: 'x',
    });
    await expect(unavailable(400)).rejects.toMatchObject({ status: 400, code: 'payments_unavailable' });
    await expect(unavailable(503)).rejects.toMatchObject({ status: 503, message: 'Payments are not configured' });
    expect(mocks.createOneTimeCheckoutSession).not.toHaveBeenCalled();
  });

  it('runs the starting hook before the session and the started hook after it', async () => {
    const order: string[] = [];
    mocks.createOneTimeCheckoutSession.mockImplementation(async () => { order.push('session'); return { checkoutUrl: 'u', sessionId: 'cs_9' }; });
    const { entry } = product({
      hooks: {
        starting: async () => { order.push('starting'); },
        started: async (_db, _env, _ctx, _pack, session) => { order.push(`started:${session.sessionId}`); },
      },
    });
    await startPrepaidPack(dbOf(), env, entry, { tenantId: 7, userId: 'u1', packId: 'a', appUrl: 'x' });
    expect(order).toEqual(['starting', 'session', 'started:cs_9']);
  });

  it('a refusal in the starting hook opens no checkout', async () => {
    const { entry } = product({ hooks: { starting: async () => { throw new PrepaidPackError('no', 403, 'payment_not_yours'); } } });
    await expect(startPrepaidPack(dbOf(), env, entry, { tenantId: 7, userId: 'u1', packId: 'a', appUrl: 'x' })).rejects.toMatchObject({ status: 403 });
    expect(mocks.createOneTimeCheckoutSession).not.toHaveBeenCalled();
  });
});

describe('completePrepaidPack', () => {
  const complete = (entry: PrepaidPackProduct, now?: Date) =>
    completePrepaidPack(dbOf(), env, entry, { tenantId: 7, checkoutSessionId: 'cs_1', now });

  it('credits the pack keyed on the payment, with the expiry the product declares', async () => {
    mocks.retrieveCheckoutSession.mockResolvedValue(paid(signed));
    const { entry, credit } = product();
    const result = await complete(entry, new Date('2026-12-06T00:00:00Z'));
    expect(result).toEqual({ applied: true, credited: 5000, balance: 777 });
    expect(credit).toHaveBeenCalledWith(expect.anything(), env, {
      tenantId: 7,
      amount: 5000,
      reference: 'test:credit:pi_1',
      memo: 'Test memo a',
      metadata: { packId: 'a', paymentRef: 'pi_1', kind: 'pack' },
      expiresAt: new Date('2027-12-06T00:00:00Z'),
    });
  });

  it('a product that never expires credits with no expiry', async () => {
    mocks.retrieveCheckoutSession.mockResolvedValue(paid(signed));
    const { entry, credit } = product({ expiryMonths: null });
    await complete(entry);
    expect(credit.mock.calls[0]![2]).toMatchObject({ expiresAt: null });
  });

  it('a payment seen twice credits once: the second arrival applies nothing', async () => {
    mocks.retrieveCheckoutSession.mockResolvedValue(paid(signed));
    const credited = vi.fn();
    const { entry } = product({ hooks: { credited: async () => { credited(); } } });
    expect((await complete(entry)).applied).toBe(true);
    expect((await complete(entry)).applied).toBe(false);
    expect(credited).toHaveBeenCalledTimes(1);
  });

  it('refuses a payment that does not cover the pack, crediting nothing', async () => {
    mocks.retrieveCheckoutSession.mockResolvedValue(paid(signed, 100));
    const { entry, credit } = product();
    await expect(complete(entry)).rejects.toMatchObject({ status: 400, code: 'payment_short', message: 'short payment' });
    expect(credit).not.toHaveBeenCalled();
  });

  it.each([
    ['another workspace\'s session', { ...signed, tenantId: '8' }, 403, 'payment_not_yours'],
    ['another flow\'s session', { ...signed, purchaseKind: 'other' }, 400, 'payment_wrong_kind'],
  ])('refuses %s', async (_label, metadata, status, code) => {
    mocks.retrieveCheckoutSession.mockResolvedValue(paid(metadata));
    const { entry, credit } = product();
    await expect(complete(entry)).rejects.toMatchObject({ status, code });
    expect(credit).not.toHaveBeenCalled();
  });

  it('refuses an unpaid or unknown session', async () => {
    const { entry } = product();
    mocks.retrieveCheckoutSession.mockResolvedValue({ ...paid(signed), paymentStatus: 'unpaid' });
    await expect(complete(entry)).rejects.toMatchObject({ status: 400, code: 'payment_not_paid' });
    mocks.retrieveCheckoutSession.mockResolvedValue(null);
    await expect(complete(entry)).rejects.toMatchObject({ status: 404, code: 'payment_not_found' });
  });

  it('refuses a pack the catalog no longer sells', async () => {
    mocks.retrieveCheckoutSession.mockResolvedValue(paid({ ...signed, packId: 'retired' }));
    await expect(complete(product().entry)).rejects.toMatchObject({ status: 404, code: 'pack_not_found', message: 'pack retired' });
  });

  it('hands beforeCredit\'s state to credited', async () => {
    mocks.retrieveCheckoutSession.mockResolvedValue(paid(signed));
    const seen = vi.fn();
    const { entry } = product({ hooks: {
      beforeCredit: async () => ({ orderId: 91 }),
      credited: async (_db, _env, _settlement, state) => { seen(state); },
    } });
    await complete(entry);
    expect(seen).toHaveBeenCalledWith({ orderId: 91 });
  });
});

describe('prepaidPackSettler (the webhook door)', () => {
  it('answers null for signed metadata that names no usable tenant', async () => {
    const { entry } = product();
    const settle = prepaidPackSettler(entry);
    for (const tenantId of [undefined, 'abc', '-5', '1.5', '0', '']) {
      const metadata: Record<string, string> = tenantId === undefined ? {} : { tenantId };
      expect(await settle(dbOf(), env, { checkoutSessionId: 'cs_1', metadata })).toBeNull();
    }
    expect(mocks.retrieveCheckoutSession).not.toHaveBeenCalled();
  });

  it('a webhook replayed twice credits once', async () => {
    mocks.retrieveCheckoutSession.mockResolvedValue(paid(signed));
    const { entry, credit } = product();
    const settle = prepaidPackSettler(entry);
    const delivery = { checkoutSessionId: 'cs_1', tenantId: 7, metadata: signed };
    expect(await settle(dbOf(), env, delivery)).toBe(true);
    expect(await settle(dbOf(), env, delivery)).toBe(false);
    expect(credit).toHaveBeenCalledTimes(2); // both attempted; the ledger's reference applied one
    expect(new Set(credit.mock.calls.map((call) => call[2].reference)).size).toBe(1);
  });

  it('falls back to the signed tenantId when the settlement carries none', async () => {
    mocks.retrieveCheckoutSession.mockResolvedValue(paid(signed));
    const { entry } = product();
    expect(await prepaidPackSettler(entry)(dbOf(), env, { checkoutSessionId: 'cs_1', metadata: signed })).toBe(true);
  });
});

describe('regression: each product still credits the same amount under the same reference through prepaidPacks', () => {
  /** The credit is the first insert into the ledger; its row is what history is keyed on. */
  const creditRow = (db: ReturnType<typeof fakeDb>) =>
    db.calls.filter((c) => c.kind === 'insert').map((c) => c.payload as Record<string, unknown>).find((row) => row.entryKind === 'grant')!;

  it('regression: a comms top-up credits the pack\'s cents one to one, no expiry', async () => {
    mocks.retrieveCheckoutSession.mockResolvedValue(paid({ purchaseKind: 'comms_topup', tenantId: '7', packId: 'comms-25' }, 2500));
    const db = fakeDb([[{ id: 1 }], aggregate('2500')]);
    const result = await completePrepaidPack(db as unknown as Db, env, commsPackProduct, { tenantId: 7, checkoutSessionId: 'cs_1' });
    expect(result).toEqual({ applied: true, credited: 2500, balance: 2500 });
    expect(creditRow(db)).toMatchObject({
      tenantId: 7, denomination: 'comm_credits', amount: '2500', reference: 'phone:topup:pi_1',
      memo: 'Communications credit — $25.00', expiresAt: null,
      metadata: { packId: 'comms-25', paymentRef: 'pi_1', kind: 'topup' },
    });
  });

  it('regression: a Spawn pack credits AI credits one to one, keyed spawn:tokens:<payment>, expiring twelve months out', async () => {
    mocks.retrieveCheckoutSession.mockResolvedValue(paid({ purchaseKind: 'spawn_tokens', tenantId: '7', packId: 'spawn-20' }, 2000));
    const db = fakeDb([[{ id: 1 }], aggregate('2000')]);
    const now = new Date('2026-12-06T00:00:00Z');
    const result = await completePrepaidPack(db as unknown as Db, env, spawnPackProduct, { tenantId: 7, checkoutSessionId: 'cs_1', now });
    expect(result).toEqual({ applied: true, credited: 2_000, balance: 2_000 });
    expect(creditRow(db)).toMatchObject({
      denomination: 'ai_credits', amount: '2000', reference: 'spawn:tokens:pi_1',
      memo: 'Roblox builder AI credits — $20.00 pack', expiresAt: new Date('2027-12-06T00:00:00Z'),
      metadata: { packId: 'spawn-20', paymentRef: 'pi_1', kind: 'pack' },
    });
  });

  it('regression: a replay pack credits its recordings keyed replay-pack:<checkout>, expiring twelve months out, and writes the order and traces once', async () => {
    mocks.retrieveCheckoutSession.mockResolvedValue(paid(
      { purchaseKind: 'replay_pack', tenantId: '7', packId: 'p10k', buyerRef: 'u1' }, 4000,
    ));
    // catalog (packs) · catalog (listing id) · existing order? · order insert · line item · credit · balance
    const db = fakeDb([[], [], [], [{ id: 501 }], [], [{ id: 1 }], aggregate('10000')]);
    const now = new Date('2026-12-06T00:00:00Z');
    const result = await completePrepaidPack(db as unknown as Db, env, replayPackProduct, { tenantId: 7, checkoutSessionId: 'cs_1', now });
    expect(result).toEqual({ applied: true, credited: 10_000, balance: 10_000 });

    const inserts = db.calls.filter((c) => c.kind === 'insert').map((c) => c.payload as Record<string, unknown>);
    expect(inserts[0]).toMatchObject({ tenantId: 7, totalCents: 4000, status: 'paid', providerRef: 'cs_1' });
    expect(String(inserts[0]!.orderNumber)).toMatch(/^RP-/);
    expect(creditRow(db)).toMatchObject({
      denomination: 'replay_recordings', accountRef: '7', amount: '10000', reference: 'replay-pack:cs_1',
      memo: 'Session replay recordings — 10,000 (p10k)',
      expiresAt: new Date('2027-12-06T00:00:00Z'),
      metadata: { packId: 'p10k', paymentRef: 'pi_1', kind: 'pack' },
    });
    expect(mocks.recordReplayTrace.mock.calls.map((c) => (c as unknown as [unknown, unknown, { verb: string }])[2].verb))
      .toEqual(['replay.payment.completed', 'replay.credits.added']);
  });

  it('regression: a replayed replay settlement credits nothing new and traces nothing', async () => {
    mocks.retrieveCheckoutSession.mockResolvedValue(paid(
      { purchaseKind: 'replay_pack', tenantId: '7', packId: 'p10k' }, 4000,
    ));
    // catalog · catalog · the order already exists · (credit conflicts) · balance
    const db = fakeDb([[], [], [{ id: 77 }], [], aggregate('10000')]);
    const result = await completePrepaidPack(db as unknown as Db, env, replayPackProduct, { tenantId: 7, checkoutSessionId: 'cs_1' });
    expect(result.applied).toBe(false);
    expect(mocks.recordReplayTrace).not.toHaveBeenCalled();
  });
});

describe('regression: replay checkout through prepaidPacks keeps its rules', () => {
  const start = (returnTo: string, overrides: { userId?: string | null; packId?: string; e?: Env } = {}) =>
    startPrepaidPack(dbOf([[]]), overrides.e ?? { ...env, APP_URL: 'https://app.example.com,https://www.example.com' } as Env, replayPackProduct, {
      tenantId: 7, userId: overrides.userId === undefined ? 'u1' : overrides.userId, packId: overrides.packId ?? 'p10k',
      billingEmail: 'buyer@example.com', appUrl: returnTo, returnTo,
    });

  it('regression: opens the checkout with the same signed metadata, hour key and query-free return URLs', async () => {
    await start('https://app.example.com/apps/insights?tab=plan');
    const call = mocks.createOneTimeCheckoutSession.mock.calls[0]![0] as Record<string, unknown>;
    expect(call).toMatchObject({
      amountCents: 4000,
      metadata: { purchaseKind: 'replay_pack', tenantId: '7', packId: 'p10k', amountCents: '4000', buyerRef: 'u1' },
      successUrl: 'https://app.example.com/apps/insights?replay_pack={CHECKOUT_SESSION_ID}',
      cancelUrl: 'https://app.example.com/apps/insights?replay_pack=cancelled',
    });
    expect(String(call.idempotencyKey)).toMatch(/^replay-pack:7:p10k:/);
  });

  it('regression: traces checkout.started then checkout.session_created against the actor', async () => {
    await start('https://app.example.com/x');
    const traces = mocks.recordReplayTrace.mock.calls.map((c) => (c as unknown as [unknown, unknown, { verb: string; actorId: string | null }])[2]);
    expect(traces.map((t) => t.verb)).toEqual(['replay.checkout.started', 'replay.checkout.session_created']);
    expect(traces.every((t) => t.actorId === 'u1')).toBe(true);
  });

  it('regression: an auto-recharge offer (no member) is attributed to autorecharge', async () => {
    await start('https://app.example.com/x', { userId: null });
    expect((mocks.createOneTimeCheckoutSession.mock.calls[0]![0] as { metadata: Record<string, string> }).metadata.buyerRef).toBe('autorecharge');
  });

  it('regression: 400s a return URL on another origin or not absolute, before any trace or session', async () => {
    for (const returnTo of ['https://evil.example.net/apps/insights', 'https://app.example.com.evil.net/x', 'http://app.example.com/x', '/relative']) {
      await expect(start(returnTo)).rejects.toMatchObject({ status: 400, code: 'invalid_return_url' });
    }
    expect(mocks.recordReplayTrace).not.toHaveBeenCalled();
    expect(mocks.createOneTimeCheckoutSession).not.toHaveBeenCalled();
  });

  it('regression: accepts any origin APP_URL lists', async () => {
    await start('https://www.example.com/apps/insights');
    expect(mocks.createOneTimeCheckoutSession).toHaveBeenCalledTimes(1);
  });

  it('regression: answers 503 when payments are not configured, and 404 for an unknown pack before any trace', async () => {
    await expect(start('https://app.example.com/replay', { e: { APP_URL: 'https://app.example.com' } as Env }))
      .rejects.toMatchObject({ status: 503, message: 'Payments are not configured' });
    await expect(start('https://app.example.com/replay', { packId: 'nope' })).rejects.toMatchObject({ status: 404 });
  });
});

describe('regression: comms and Spawn checkouts keep their return URLs and keys', () => {
  it('regression: comms returns to the console inbox and keys the session per tenant, pack and day', async () => {
    await startPrepaidPack(dbOf(), env, commsPackProduct, {
      tenantId: 7, userId: 'u1', packId: 'comms-10', appUrl: 'https://app.example.com', now: new Date('2026-12-06T10:00:00Z'),
    });
    expect(mocks.createOneTimeCheckoutSession.mock.calls[0]![0]).toMatchObject({
      amountCents: 1000,
      successUrl: 'https://app.example.com/inbox?tab=phone&topup={CHECKOUT_SESSION_ID}',
      cancelUrl: 'https://app.example.com/inbox?tab=phone&topup=cancelled',
      idempotencyKey: 'comms:7:comms-10:2026-12-06',
      metadata: { purchaseKind: 'comms_topup', tenantId: '7', packId: 'comms-10', amountCents: '1000' },
    });
  });

  it('regression: an unknown comms pack is refused before a session opens', async () => {
    await expect(startPrepaidPack(dbOf(), env, commsPackProduct, { tenantId: 7, userId: 'u1', packId: 'comms-3', appUrl: 'x' }))
      .rejects.toBeInstanceOf(PrepaidPackError);
    expect(mocks.createOneTimeCheckoutSession).not.toHaveBeenCalled();
  });

  it('regression: Spawn returns to the parent page when a grown-up pays, and the trial member is refused first', async () => {
    const hook = vi.spyOn(spawnPackProduct.hooks!, 'starting').mockResolvedValue(undefined);
    await startPrepaidPack(dbOf(), env, spawnPackProduct, {
      tenantId: 7, userId: 'u1', packId: 'spawn-10', appUrl: 'https://app.example.com',
      returnTo: { kind: 'parent', token: 'tok en' }, now: new Date('2026-12-06T10:00:00Z'),
    });
    expect(hook).toHaveBeenCalledTimes(1);
    expect(mocks.createOneTimeCheckoutSession.mock.calls[0]![0]).toMatchObject({
      successUrl: 'https://app.example.com/spawn/parent?t=tok%20en&tokens={CHECKOUT_SESSION_ID}',
      cancelUrl: 'https://app.example.com/spawn/parent?t=tok%20en&tokens=cancelled',
      idempotencyKey: 'spawn-tokens:7:spawn-10:2026-12-06',
    });

    hook.mockRejectedValue(new Error('Join Spawn to buy tokens'));
    mocks.createOneTimeCheckoutSession.mockClear();
    await expect(startPrepaidPack(dbOf(), env, spawnPackProduct, { tenantId: 7, userId: 'u1', packId: 'spawn-10', appUrl: 'x' }))
      .rejects.toThrow('Join Spawn to buy tokens');
    expect(mocks.createOneTimeCheckoutSession).not.toHaveBeenCalled();
    hook.mockRestore();
  });
});
