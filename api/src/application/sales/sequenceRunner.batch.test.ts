import { describe, expect, it, vi } from 'vitest';

vi.mock('../mailbox/mailboxService', () => ({ sendFromMailbox: vi.fn() }));
vi.mock('../social/socialService', () => ({ publishSocialPost: vi.fn(), resolvePublishableAccounts: vi.fn() }));
vi.mock('../activity/activityLog', () => ({ recordActivity: vi.fn(), SYSTEM_ACTOR: { type: 'system' } }));

import { runSequenceSweep } from './sequenceRunner';
import { BATCH_SIZES } from '../operations/batchSizes';
import type { Env } from '../../env';
import type { Db } from '../../infrastructure/database/connection';

/** Records every `.limit(n)`; the sweep read resolves no rows (an idle tick). */
function fakeDb() {
  const limits: number[] = [];
  const chain = (): Promise<never[]> => {
    const p = Promise.resolve<never[]>([]);
    return Object.assign(p, {
      innerJoin: () => chain(), where: () => chain(), orderBy: () => chain(),
      limit: (n: number) => { limits.push(n); return p; },
    });
  };
  const db = { select: () => ({ from: () => chain() }), batch: async () => [] } as unknown as Db;
  return { db, limits };
}

const NOW = new Date('2026-10-17T12:00:00.000Z');

describe('runSequenceSweep batch size', () => {
  it('regression: the cadence read defaults to BATCH_SIZES["sequence-cadence"]', async () => {
    const { db, limits } = fakeDb();
    await runSequenceSweep({} as Env, NOW, db);
    expect(limits).toEqual([BATCH_SIZES['sequence-cadence']]);
  });

  it('regression: the cadence read honours an explicit batchSize', async () => {
    const { db, limits } = fakeDb();
    await runSequenceSweep({} as Env, NOW, db, { batchSize: 7 });
    expect(limits).toEqual([7]);
  });
});
