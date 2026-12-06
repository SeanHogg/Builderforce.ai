import { beforeEach, describe, expect, it, vi } from 'vitest';

const { recipients, sendTransactional, sendNotice, mark } = vi.hoisted(() => ({
  recipients: vi.fn(),
  sendTransactional: vi.fn(),
  sendNotice: vi.fn(),
  mark: vi.fn(),
}));
vi.mock('../tenant/tenantRecipients', () => ({ listTenantRecipients: recipients }));
vi.mock('../email/sendEmail', () => ({ sendTransactionalEmail: sendTransactional }));
vi.mock('../../infrastructure/email/EmailService', () => ({ sendStorageCapNoticeEmail: sendNotice }));
vi.mock('../observability/caughtErrorReporter', () => ({ reportCaughtError: vi.fn() }));
vi.mock('./tenantStorageUsageRepository', async () => {
  const actual = await vi.importActual<typeof import('./tenantStorageUsageRepository')>('./tenantStorageUsageRepository');
  return { ...actual, markStorageThresholdNotified: mark };
});

import { notifyStorageThreshold, storageThresholdDue } from './storageCapNotifier';

const NOW = new Date('2026-12-15T12:00:00.000Z');
const prior = (over: { notified80At?: string | null; notified100At?: string | null } = {}) => ({ notified80At: null, notified100At: null, ...over });

describe('storageThresholdDue: once per threshold per month', () => {
  it('is quiet below 80%', () => {
    expect(storageThresholdDue(0.79, prior(), NOW)).toBeNull();
  });

  it('owes the 80% mail at 80% until it is stamped this month', () => {
    expect(storageThresholdDue(0.8, prior(), NOW)).toBe(80);
    expect(storageThresholdDue(0.95, prior(), NOW)).toBe(80);
    expect(storageThresholdDue(0.85, prior({ notified80At: '2026-12-02T00:00:00.000Z' }), NOW)).toBeNull();
  });

  it('owes the 100% mail at the cap until it is stamped this month', () => {
    expect(storageThresholdDue(1, prior(), NOW)).toBe(100);
    expect(storageThresholdDue(1.2, prior({ notified80At: '2026-12-02T00:00:00.000Z' }), NOW)).toBe(100);
    expect(storageThresholdDue(1, prior({ notified100At: '2026-12-03T00:00:00.000Z' }), NOW)).toBeNull();
  });

  it('does not send the 80% mail after the 100% one in the same month (a cleanup back to 90%)', () => {
    expect(storageThresholdDue(0.9, prior({ notified100At: '2026-12-03T00:00:00.000Z' }), NOW)).toBeNull();
  });

  it('mails again in a NEW month: last month\'s stamps no longer count', () => {
    const lastMonth = prior({ notified80At: '2026-11-20T00:00:00.000Z', notified100At: '2026-11-21T00:00:00.000Z' });
    expect(storageThresholdDue(0.9, lastMonth, NOW)).toBe(80);
    expect(storageThresholdDue(1, lastMonth, NOW)).toBe(100);
  });

  it('treats a tenant with no prior measurement as owed', () => {
    expect(storageThresholdDue(1, undefined, NOW)).toBe(100);
  });
});

describe('notifyStorageThreshold', () => {
  beforeEach(() => {
    recipients.mockReset();
    sendTransactional.mockReset();
    sendNotice.mockReset();
    mark.mockReset();
    sendTransactional.mockImplementation(async (_env, _db, _to, send: (ctx: { locale: string }) => Promise<void>) => { await send({ locale: 'fr' }); });
    sendNotice.mockResolvedValue(undefined);
    mark.mockResolvedValue(undefined);
  });
  const env = { APP_URL: 'https://builderforce.ai' } as never;
  const input = { tenantId: 5, threshold: 80 as const, usedBytes: 40, capBytes: 50 };

  it('mails the OWNERS in their locale and stamps the 80% column', async () => {
    recipients.mockResolvedValue([{ userId: 'u1', email: 'owner@x.test' }]);
    await expect(notifyStorageThreshold(env, {} as never, input, NOW)).resolves.toBe(1);
    expect(recipients).toHaveBeenCalledWith(expect.anything(), 5, ['owner']);
    expect(sendNotice).toHaveBeenCalledWith(env, 'owner@x.test', expect.objectContaining({ threshold: 80, usedBytes: 40, capBytes: 50, appBaseUrl: 'https://builderforce.ai' }), 'fr');
    expect(mark).toHaveBeenCalledTimes(1);
    expect(mark).toHaveBeenCalledWith(env, expect.anything(), 5, 80, NOW);
  });

  it('stamps BOTH columns when it mails 100%', async () => {
    recipients.mockResolvedValue([{ userId: 'u1', email: 'owner@x.test' }]);
    await notifyStorageThreshold(env, {} as never, { ...input, threshold: 100 }, NOW);
    expect(mark.mock.calls.map((call) => call[3]).sort()).toEqual([100, 80]);
  });

  it('does not stamp when there is no owner to mail, so the next run tries again', async () => {
    recipients.mockResolvedValue([]);
    await expect(notifyStorageThreshold(env, {} as never, input, NOW)).resolves.toBe(0);
    expect(mark).not.toHaveBeenCalled();
  });

  it('one undeliverable address does not suppress the others', async () => {
    recipients.mockResolvedValue([{ userId: 'u1', email: 'bad@x.test' }, { userId: 'u2', email: 'ok@x.test' }]);
    sendNotice.mockImplementation(async (_env, to: string) => { if (to === 'bad@x.test') throw new Error('bounce'); });
    await expect(notifyStorageThreshold(env, {} as never, input, NOW)).resolves.toBe(1);
    expect(mark).toHaveBeenCalledTimes(1);
  });
});
