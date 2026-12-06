/**
 * `databaseForConnection` — the ONE primary-or-transactional pick the retention purge, the
 * table-maintenance sweep, the storage-pressure probe and the admin VACUUM route share.
 */
import { describe, expect, it } from 'vitest';
import { buildDatabase, buildTransactionalDatabase, databaseForConnection } from './connection';
import type { Env } from '../../env';

const BASE_ENV = {
  NEON_DATABASE_URL: 'postgres://user:pass@core.neon.tech/core',
  CORS_ORIGINS: '',
  ENVIRONMENT: 'test',
} as unknown as Env;

describe('databaseForConnection', () => {
  it('primary is the core handle', () => {
    expect(databaseForConnection(BASE_ENV, 'primary')).toBe(buildDatabase(BASE_ENV));
  });

  it('primary is the handle the caller passes (a request handle or a test double)', () => {
    const held = buildDatabase({ ...BASE_ENV } as Env);
    expect(databaseForConnection(BASE_ENV, 'primary', held)).toBe(held);
  });

  it('transactional is the core handle when the operational URL is unbound', () => {
    const core = buildDatabase(BASE_ENV);
    expect(databaseForConnection(BASE_ENV, 'transactional')).toBe(core);
  });

  it('regression: transactional resolves to the same handle buildTransactionalDatabase returns', () => {
    const env = { ...BASE_ENV, NEON_TRANSACTIONAL_DATABASE_URL: 'postgres://user:pass@ops.neon.tech/ops' } as Env;
    const core = buildDatabase(env);
    const operational = databaseForConnection(env, 'transactional');
    expect(operational).not.toBe(core);
    expect(operational).toBe(buildTransactionalDatabase(env));
    expect(databaseForConnection(env, 'transactional', core)).toBe(operational);
  });
});
