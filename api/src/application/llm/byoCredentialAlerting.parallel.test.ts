/** Failures that arrive together tell the owner once. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Env } from '../../env';
import type { ProviderAuthAlert } from './providerAuthAlerts';

const mocks = vi.hoisted(() => ({
  notified: vi.fn(async (..._args: unknown[]) => undefined),
  report: vi.fn(),
  // Every caller reads "no alert yet": the stored alert is not visible to the others in time.
  recorded: vi.fn(async () => undefined),
}));
vi.mock('../email/sendEmail', () => ({ sendTransactionalEmail: mocks.notified }));
vi.mock('../approval/approvalNotifier', () => ({ getManagerEmails: async () => ['owner@example.com'] }));
vi.mock('../../infrastructure/database/connection', async (original) => ({
  ...(await original<typeof import('../../infrastructure/database/connection')>()),
  buildDatabase: () => ({}),
}));
vi.mock('../observability/caughtErrorReporter', async (original) => ({
  ...(await original<typeof import('../observability/caughtErrorReporter')>()),
  reportCaughtError: mocks.report,
}));
vi.mock('./providerAuthAlerts', async (original) => ({
  ...(await original<typeof import('./providerAuthAlerts')>()),
  loadProviderAuthAlert: async () => null,
  recordProviderAuthAlert: mocks.recorded,
}));
const probes = vi.hoisted(() => ({ provider: vi.fn(async (): Promise<unknown[]> => []) }));
vi.mock('./byoCredentialHealth', () => ({
  probeTenantByoProviders: probes.provider, probeTenantOpenRouterConnections: async () => [],
}));

import { raiseProviderAuthAlert } from './byoCredentialAlerting';
import { runByoCredentialHealthForTenant } from './byoCredentialHealthCron';
import { TenantRateLimiterDO } from '../../infrastructure/ratelimit/TenantRateLimiterDO';

const alert: ProviderAuthAlert = { provider: 'openai', reason: 'rejected', status: 401, vendor: 'openai-codex', at: 1 };

/** The real limiter object, one per name, over in-memory storage. */
function limited(): Env {
  const objects = new Map<string, TenantRateLimiterDO>();
  return {
    TENANT_RATE_LIMITER: {
      idFromName: (name: string) => name,
      get: (name: string) => {
        if (!objects.has(name)) {
          objects.set(name, new TenantRateLimiterDO({ storage: { get: async () => undefined, put: async () => undefined } } as never));
        }
        return objects.get(name)!;
      },
    },
  } as unknown as Env;
}

beforeEach(() => { vi.clearAllMocks(); });

describe('one break, one notice', () => {
  it('regression: parallel failures of one provider send one email and all record the alert', async () => {
    const env = limited();
    const outcomes = await Promise.all(Array.from({ length: 5 }, () => raiseProviderAuthAlert(env, 7, alert)));
    expect(mocks.notified).toHaveBeenCalledTimes(1);
    expect(outcomes.filter((o) => o.transitioned)).toHaveLength(1);
    expect(mocks.recorded).toHaveBeenCalledTimes(5);
  });

  it('another provider and another workspace are told on their own', async () => {
    const env = limited();
    await raiseProviderAuthAlert(env, 7, alert);
    await raiseProviderAuthAlert(env, 7, { ...alert, provider: 'xai' });
    await raiseProviderAuthAlert(env, 8, alert);
    expect(mocks.notified).toHaveBeenCalledTimes(3);
  });

  it('regression: the daily sweep does not repeat a notice a live run just sent', async () => {
    const env = limited();
    probes.provider.mockResolvedValue([{ result: { provider: 'openai', ok: false, alert }, previousAlert: null }]);
    await raiseProviderAuthAlert(env, 7, alert);
    expect(await runByoCredentialHealthForTenant(env, 7)).toMatchObject({ newlyBroken: 0, emailed: 0 });
    expect(mocks.notified).toHaveBeenCalledTimes(1);
    expect(await runByoCredentialHealthForTenant(env, 8)).toMatchObject({ newlyBroken: 1, emailed: 1 });
  });

  it('an unreachable limiter still tells the owner, and is reported', async () => {
    const env = { TENANT_RATE_LIMITER: { idFromName: (n: string) => n, get: () => ({ fetch: async () => { throw new Error('down'); } }) } } as unknown as Env;
    await raiseProviderAuthAlert(env, 7, alert);
    expect(mocks.notified).toHaveBeenCalledTimes(1);
    expect(mocks.report).toHaveBeenCalledWith(expect.any(Error), expect.objectContaining({ operation: 'claimWindow' }));
  });
});
