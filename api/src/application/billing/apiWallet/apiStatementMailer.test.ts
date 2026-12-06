import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Db } from '../../../infrastructure/database/connection';
import type { Env } from '../../../env';

const mocks = vi.hoisted(() => ({
  claim: vi.fn(),
  release: vi.fn(async () => undefined),
  load: vi.fn(),
  recipients: vi.fn(),
  send: vi.fn(async () => undefined),
}));

vi.mock('./apiStatementRepository', () => ({
  claimStatementSend: mocks.claim, releaseStatementSend: mocks.release, loadApiStatement: mocks.load,
}));
vi.mock('../../tenant/tenantRecipients', () => ({ listTenantRecipients: mocks.recipients }));
vi.mock('../../email/sendEmail', () => ({
  sendTransactionalEmail: async (_e: unknown, _d: unknown, _to: string, send: (c: { locale: string }) => Promise<void>) => send({ locale: 'en' }),
}));
vi.mock('../../../infrastructure/email/EmailService', () => ({ sendApiBalanceStatementEmail: mocks.send }));
vi.mock('../../observability/caughtErrorReporter', () => ({ reportCaughtError: vi.fn() }));

import { sendStatementIfDue } from './apiStatementMailer';

const env = {} as Env;
const db = {} as Db;
const now = new Date('2026-12-03T10:00:00Z');
const statement = { month: '2026-11', openingCents: 0, topUpsCents: 1_000, refundsCents: 0, debits: [], closingCents: 1_000 };

beforeEach(() => {
  Object.values(mocks).forEach((m) => m.mockReset());
  mocks.recipients.mockResolvedValue([{ userId: 'u1', email: 'owner@example.com' }]);
  mocks.load.mockResolvedValue(statement);
});

describe('sendStatementIfDue', () => {
  it("claims LAST month's statement, mails the owners once, and a second trigger in the month sends nothing", async () => {
    mocks.claim.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    expect(await sendStatementIfDue(env, db, 7, now)).toBe('sent');
    expect(await sendStatementIfDue(env, db, 7, now)).toBe('already_claimed');
    expect(mocks.claim).toHaveBeenCalledWith(db, 7, '2026-11');
    expect(mocks.send).toHaveBeenCalledTimes(1);
  });

  it('sends nothing for a month that moved nothing, and keeps the claim', async () => {
    mocks.claim.mockResolvedValue(true);
    mocks.load.mockResolvedValue({ ...statement, topUpsCents: 0, closingCents: 0 });
    expect(await sendStatementIfDue(env, db, 7, now)).toBe('nothing_to_state');
    expect(mocks.send).not.toHaveBeenCalled();
    expect(mocks.release).not.toHaveBeenCalled();
  });

  it('gives the claim back when the mail reached nobody, so the next trigger retries', async () => {
    mocks.claim.mockResolvedValue(true);
    mocks.recipients.mockResolvedValue([]);
    expect(await sendStatementIfDue(env, db, 7, now)).toBe('no_recipient');
    expect(mocks.release).toHaveBeenCalledWith(db, 7, '2026-11');
  });
});
