import { describe, expect, it, vi } from 'vitest';
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';
import { recordContainerMinutes, tenantOfContainerInstance } from './containerMinutes';
import type { ContainerSpan } from './containerSpan';

/** A drizzle double: every select resolves to `rows`; every insert is recorded and returns an id. */
function fakeDb(rows: Array<{ tenantId: number }>, insertReturns: Array<{ id: number }> = [{ id: 1 }]) {
  const inserted: unknown[] = [];
  const db = {
    select: () => ({ from: () => ({ where: () => ({ limit: async () => rows }) }) }),
    insert: () => ({
      values: (value: unknown) => {
        inserted.push(value);
        return { onConflictDoNothing: () => ({ returning: async () => insertReturns }) };
      },
    }),
  };
  return { db: db as unknown as Db, inserted };
}

const span = (over: Partial<ContainerSpan> = {}): ContainerSpan => ({
  kind: 'agent', instance: 'exec:42', startedAtMs: 1_000, stoppedAtMs: 181_000, minutes: 3, ...over,
});

vi.mock('../../infrastructure/cache/readThroughCache', () => ({
  OUTAGE_STALE_TTL_SECONDS: 7 * 24 * 3600,
  getOrSetCached: async (_env: unknown, _key: string, load: () => Promise<unknown>) => load(),
  invalidateCached: async () => {},
}));

describe('tenantOfContainerInstance', () => {
  it('resolves the workspace from the run an instance is named for', async () => {
    const { db } = fakeDb([{ tenantId: 9 }]);
    expect(await tenantOfContainerInstance(db, 'exec:42')).toBe(9);
    expect(await tenantOfContainerInstance(db, 'qa-exec:7a1b')).toBe(9);
    expect(await tenantOfContainerInstance(db, 'stage-sandbox:7a1b')).toBe(9);
  });

  it('knows no workspace for an unnamed instance, an unknown prefix, a bad id or a missing run', async () => {
    const { db } = fakeDb([]);
    expect(await tenantOfContainerInstance(db, null)).toBeNull();
    expect(await tenantOfContainerInstance(db, 'webscan:1')).toBeNull();
    expect(await tenantOfContainerInstance(db, 'exec:not-a-number')).toBeNull();
    expect(await tenantOfContainerInstance(db, 'exec:42')).toBeNull();
  });
});

describe('recordContainerMinutes', () => {
  it('writes one container_minutes spend against the workspace, keyed on the instance and its start', async () => {
    const { db, inserted } = fakeDb([{ tenantId: 9 }]);

    expect(await recordContainerMinutes(db, {} as Env, span())).toBe(true);

    expect(inserted).toEqual([expect.objectContaining({
      tenantId: 9,
      accountKind: 'tenant',
      accountRef: 'tenant:9',
      denomination: 'container_minutes',
      amount: '-3',
      entryKind: 'spend',
      reference: 'container:exec:42:1000',
    })]);
  });

  it('regression: a redelivered stop is idempotent — the second write reports not-recorded', async () => {
    const { db } = fakeDb([{ tenantId: 9 }], []);
    expect(await recordContainerMinutes(db, {} as Env, span())).toBe(false);
  });

  it('records nothing for a container that belongs to no workspace (a web scan, a managed host)', async () => {
    const { db, inserted } = fakeDb([]);
    expect(await recordContainerMinutes(db, {} as Env, span({ instance: 'webscan:1' }))).toBe(false);
    expect(inserted).toEqual([]);
  });
});
