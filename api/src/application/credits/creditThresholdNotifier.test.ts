import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  first: vi.fn(),
  stamps: new Map<string, unknown>(),
  balance: vi.fn(),
  planRow: vi.fn(),
  seats: vi.fn(),
  mail: vi.fn(),
  sendNotice: vi.fn(),
  reported: [] as unknown[],
}));

vi.mock('../../infrastructure/cache/firstInWindow', () => ({ firstInWindow: (...a: unknown[]) => h.first(...a) }));
vi.mock('../../infrastructure/cache/readThroughCache', () => ({
  peekCached: async (_env: unknown, key: string) => h.stamps.get(key) ?? null,
  setCached: async (_env: unknown, key: string, value: unknown) => { h.stamps.set(key, value); },
}));
vi.mock('./creditLedger', () => ({ creditBalance: (...a: unknown[]) => h.balance(...a) }));
vi.mock('../tenant/tenantPlanSnapshot', () => ({
  loadTenantPlanRow: (...a: unknown[]) => h.planRow(...a),
  limitsInputOf: (row: { plan: string } | null) => ({ effectivePlan: row?.plan ?? 'free', limitsEffectiveFrom: null }),
  effectivePlanOf: (row: { plan: string } | null) => row?.plan ?? 'free',
}));
vi.mock('../storage/tenantStorageCap', () => ({ seatsFor: (...a: unknown[]) => h.seats(...a) }));
vi.mock('../../domain/tenant/PlanLimits', () => ({
  // 450 credits a seat; the test plans read as their names.
  resolveAiCreditsMonthly: ({ effectivePlan, seats }: { effectivePlan: string; seats: number }) =>
    effectivePlan === 'unlimited' ? -1 : effectivePlan === 'none' ? 0 : 450 * seats,
}));
vi.mock('../notifications/ownerThresholdNotice', async (orig) => ({
  ...(await orig<typeof import('../notifications/ownerThresholdNotice')>()),
  mailTenantOwners: async (_env: unknown, _db: unknown, tenantId: number, send: (email: string, locale: string) => Promise<void>) => {
    h.mail(tenantId);
    await send('owner@example.com', 'en');
    return 1;
  },
}));
vi.mock('../../infrastructure/email/EmailService', () => ({ sendCreditCapNoticeEmail: (...a: unknown[]) => h.sendNotice(...a) }));
vi.mock('../observability/caughtErrorReporter', () => ({ reportCaughtError: (e: unknown) => { h.reported.push(e); } }));

import { creditUsageRatio, noteCreditDebit } from './creditThresholdNotifier';

const env = { APP_URL: 'https://app.example' } as never;
const db = {} as never;
const NOW = new Date('2026-12-15T12:00:00.000Z');
const debit = { tenantId: 7, credits: 3, replayed: false };

beforeEach(() => {
  h.first.mockReset().mockResolvedValue(true);
  h.stamps.clear();
  h.balance.mockReset();
  h.planRow.mockReset().mockResolvedValue({ plan: 'pro', tenantUsageOverride: null });
  h.seats.mockReset().mockResolvedValue(1);
  h.mail.mockReset();
  h.sendNotice.mockReset().mockResolvedValue(undefined);
  h.reported.length = 0;
});

describe('creditUsageRatio', () => {
  it('is the share of the allowance the balance no longer covers; null without a finite allowance', () => {
    expect(creditUsageRatio(90, 450)).toBeCloseTo(0.8);
    expect(creditUsageRatio(0, 450)).toBe(1);
    expect(creditUsageRatio(900, 450)).toBe(-1);
    expect(creditUsageRatio(5, -1)).toBeNull();
    expect(creditUsageRatio(5, 0)).toBeNull();
  });
});

describe('noteCreditDebit', () => {
  it('mails the owners once at 80%, with what is left and the allowance', async () => {
    h.balance.mockResolvedValue(90);
    await noteCreditDebit(env, db, debit, NOW);
    expect(h.sendNotice).toHaveBeenCalledWith(env, 'owner@example.com', {
      threshold: 80, remainingCredits: 90, allowanceCredits: 450, appBaseUrl: 'https://app.example',
    }, 'en');
    // Same month, still at 80%: stamped, so quiet.
    await noteCreditDebit(env, db, debit, NOW);
    expect(h.sendNotice).toHaveBeenCalledTimes(1);
  });

  it('mails 100% at zero, after the 80% one, then never again that month — and stops before any read', async () => {
    h.balance.mockResolvedValue(90);
    await noteCreditDebit(env, db, debit, NOW);
    h.balance.mockResolvedValue(0);
    await noteCreditDebit(env, db, debit, NOW);
    expect(h.sendNotice.mock.calls.map((c) => (c[2] as { threshold: number }).threshold)).toEqual([80, 100]);

    h.planRow.mockClear();
    h.balance.mockClear();
    await noteCreditDebit(env, db, debit, NOW);
    expect(h.sendNotice).toHaveBeenCalledTimes(2);
    expect(h.planRow).not.toHaveBeenCalled();
    expect(h.balance).not.toHaveBeenCalled();
  });

  it('a 100% crossing also stamps 80%, so a top-up back to 85% sends nothing that month', async () => {
    h.balance.mockResolvedValue(0);
    await noteCreditDebit(env, db, debit, NOW);
    h.stamps.delete([...h.stamps.keys()].find((k) => k.endsWith(':100'))!);
    h.balance.mockResolvedValue(70);
    await noteCreditDebit(env, db, debit, NOW);
    expect(h.sendNotice).toHaveBeenCalledTimes(1);
  });

  it('mails again in a new month', async () => {
    h.balance.mockResolvedValue(90);
    await noteCreditDebit(env, db, debit, NOW);
    await noteCreditDebit(env, db, debit, new Date('2027-01-03T00:00:00.000Z'));
    expect(h.sendNotice).toHaveBeenCalledTimes(2);
  });

  it('regression: costs no read per call — replays, free calls and throttled checks never touch the wallet', async () => {
    h.balance.mockResolvedValue(0);
    await noteCreditDebit(env, db, { ...debit, replayed: true }, NOW);
    await noteCreditDebit(env, db, { ...debit, credits: 0 }, NOW);
    h.first.mockResolvedValue(false);
    await noteCreditDebit(env, db, debit, NOW);
    expect(h.planRow).not.toHaveBeenCalled();
    expect(h.balance).not.toHaveBeenCalled();
    expect(h.sendNotice).not.toHaveBeenCalled();
  });

  it('is quiet below 80%, with packs above the allowance, and without a finite allowance', async () => {
    h.balance.mockResolvedValue(100);
    await noteCreditDebit(env, db, debit, NOW);
    h.balance.mockResolvedValue(5_000);
    await noteCreditDebit(env, db, debit, NOW);
    h.planRow.mockResolvedValue({ plan: 'unlimited', tenantUsageOverride: null });
    await noteCreditDebit(env, db, debit, NOW);
    h.planRow.mockResolvedValue({ plan: 'none', tenantUsageOverride: null });
    await noteCreditDebit(env, db, debit, NOW);
    expect(h.sendNotice).not.toHaveBeenCalled();
  });

  it('never throws: a failed read is reported', async () => {
    h.balance.mockRejectedValue(new Error('ledger down'));
    await expect(noteCreditDebit(env, db, debit, NOW)).resolves.toBeUndefined();
    expect(h.reported).toHaveLength(1);
  });
});
