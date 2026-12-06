import { describe, expect, it, vi } from 'vitest';
import { listTenantRecipients, MANAGER_NOTIFICATION_ROLES } from './tenantRecipients';

/** A drizzle-shaped chain whose terminal `where` is awaitable and also exposes `limit`. */
function fakeDb(rows: Array<{ userId: string; email: string }>) {
  const limit = vi.fn(async (n: number) => rows.slice(0, n));
  const where = vi.fn(() => Object.assign(Promise.resolve(rows), { limit }));
  const chain = { from: () => chain, innerJoin: () => chain, where };
  return { db: { select: () => chain } as never, where, limit };
}

describe('listTenantRecipients', () => {
  const rows = [
    { userId: 'u1', email: 'a@example.com' },
    { userId: 'u2', email: 'b@example.com' },
  ];

  it('defaults to the owner and manager audience', () => {
    expect([...MANAGER_NOTIFICATION_ROLES]).toEqual(['owner', 'manager']);
  });

  it('returns every matching recipient when no limit is given', async () => {
    const { db, limit } = fakeDb(rows);
    await expect(listTenantRecipients(db, 1)).resolves.toEqual(rows);
    expect(limit).not.toHaveBeenCalled();
  });

  it('applies the limit when one is given', async () => {
    const { db, limit } = fakeDb(rows);
    await expect(listTenantRecipients(db, 1, ['owner'], 1)).resolves.toEqual([rows[0]]);
    expect(limit).toHaveBeenCalledWith(1);
  });
});
