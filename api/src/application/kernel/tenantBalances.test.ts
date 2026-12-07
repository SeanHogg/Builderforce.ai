import { describe, expect, it } from 'vitest';
import { fakeDb } from '../../../test/fakeDb';
import { AI_CREDITS, API_USD } from './denominations';
import { tenantWalletBalances } from './tenantBalances';

const NOW = new Date('2026-12-07T12:00:00Z');

describe('tenantWalletBalances — many tenants in one read', () => {
  it('issues no query for an empty page', async () => {
    const db = fakeDb();
    const out = await tenantWalletBalances(db as never, [API_USD], [], NOW);
    expect(out.get(API_USD)?.size).toBe(0);
    expect(db.calls).toHaveLength(0);
  });

  it('reads the plain SUM plus live holds in ONE grouped query when nothing expires', async () => {
    const db = fakeDb([[
      { tenantId: 1, denomination: AI_CREDITS, total: '500', expiring: '0', holds: '-40' },
      { tenantId: 2, denomination: AI_CREDITS, total: '10', expiring: '0', holds: '0' },
    ]]);
    const out = await tenantWalletBalances(db as never, [API_USD, AI_CREDITS], [1, 2, 3], NOW);
    expect(out.get(AI_CREDITS)?.get(1)).toBe(460);
    expect(out.get(AI_CREDITS)?.get(2)).toBe(10);
    expect(out.get(API_USD)?.get(1)).toBeUndefined();
    expect(db.calls).toHaveLength(1);
    expect(db.calls[0]?.chain).toContain('groupBy');
  });

  it('replays FIFO (one more query) only for accounts holding an expiring grant', async () => {
    const db = fakeDb([
      [
        { tenantId: 1, denomination: API_USD, total: '700', expiring: '1', holds: '-100' },
        { tenantId: 2, denomination: AI_CREDITS, total: '25', expiring: '0', holds: '0' },
      ],
      [
        // A lapsed $10 grant and a live $5 grant; $3 spent while both were live eats the lapsed one first.
        { tenantId: 1, denomination: API_USD, id: 1, amount: '1000', reference: 'a', occurredAt: '2026-01-01T00:00:00Z', expiresAt: '2026-06-01T00:00:00Z' },
        { tenantId: 1, denomination: API_USD, id: 2, amount: '500', reference: 'b', occurredAt: '2026-02-01T00:00:00Z', expiresAt: '2027-02-01T00:00:00Z' },
        { tenantId: 1, denomination: API_USD, id: 3, amount: '-300', reference: 'c', occurredAt: '2026-03-01T00:00:00Z', expiresAt: null },
      ],
    ]);
    const out = await tenantWalletBalances(db as never, [API_USD, AI_CREDITS], [1, 2], NOW);
    expect(out.get(API_USD)?.get(1)).toBe(400);
    expect(out.get(AI_CREDITS)?.get(2)).toBe(25);
    expect(db.calls).toHaveLength(2);
  });
});
