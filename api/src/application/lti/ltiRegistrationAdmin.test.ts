import { describe, expect, it, vi } from 'vitest';

vi.mock('./LtiService', () => ({
  invalidateRegistrations: vi.fn(async () => undefined),
  publicHalfOf: vi.fn(),
}));

import { disableRegistration, enableRegistration, LtiAdminError } from './ltiRegistrationAdmin';
import { invalidateRegistrations } from './LtiService';
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';

const NOW = new Date('2026-01-02T03:04:05.000Z');

/** A db whose update chain records the `set` payload and returns `rows`. */
function fakeDb(rows: unknown[]) {
  const set = vi.fn();
  const chain = {
    set: (v: unknown) => { set(v); return chain; },
    where: () => chain,
    returning: async () => rows,
  };
  return { db: { update: () => chain } as unknown as Db, set };
}

const row = (status: string) => ({
  id: 7, label: 'Uni', issuer: 'https://lms', clientId: 'c', deploymentIds: ['d'],
  authLoginUrl: 'https://a', accessTokenUrl: 'https://t', keySetUrl: 'https://k',
  toolKeyId: 'kid', status, createdAt: NOW, updatedAt: NOW,
});

describe('disable/enable registration', () => {
  it("regression: disableRegistration writes status 'disabled' and enableRegistration writes 'active'", async () => {
    const env = {} as Env;
    const off = fakeDb([row('disabled')]);
    const disabled = await disableRegistration(env, off.db, 1, 7);
    expect(off.set).toHaveBeenCalledWith(expect.objectContaining({ status: 'disabled' }));
    expect(disabled.status).toBe('disabled');

    const on = fakeDb([row('active')]);
    const enabled = await enableRegistration(env, on.db, 1, 7);
    expect(on.set).toHaveBeenCalledWith(expect.objectContaining({ status: 'active' }));
    expect(enabled.status).toBe('active');
    expect(invalidateRegistrations).toHaveBeenCalledTimes(2);
  });

  it('regression: a registration outside the workspace is a 404 for both', async () => {
    const env = {} as Env;
    await expect(disableRegistration(env, fakeDb([]).db, 1, 99)).rejects.toBeInstanceOf(LtiAdminError);
    await expect(enableRegistration(env, fakeDb([]).db, 1, 99)).rejects.toMatchObject({ status: 404 });
  });
});
