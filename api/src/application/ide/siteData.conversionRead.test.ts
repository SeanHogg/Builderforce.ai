import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  calls: 0,
  orderBy: [] as unknown[],
  payload: { title: 'Milk' } as Record<string, unknown>,
  /** The collection row's `created_by_conversion`. */
  owned: true,
}));

vi.mock('./siteTicketBridge', () => ({ raiseTicketForSiteRecord: vi.fn() }));
vi.mock('./appsDatabase', () => ({
  appsDatabaseOf: () => ({
    select: () => {
      h.calls += 1;
      const first = h.calls % 2 === 1;
      const chain = {
        from: () => chain,
        where: () => chain,
        orderBy: (dir: unknown) => { h.orderBy.push(dir); return chain; },
        limit: async () => (first
          ? [{ id: 4, createdByConversion: h.owned }]
          : [{ id: 1, payload: h.payload, email: 'ada@example.com', createdAt: new Date('2026-12-01T00:00:00Z') }]),
      };
      return chain;
    },
  }),
}));

import { PgDialect } from 'drizzle-orm/pg-core';
import type { SQL } from 'drizzle-orm';
import { listSiteRecordsForHandler } from './siteData';

/** The ORDER BY the read asked for, as SQL text (`… asc` / `… desc`). */
const direction = (order: unknown): string => (/\b(asc|desc)\s*$/i.exec(new PgDialect().sqlToQuery(order as SQL).sql)?.[1] ?? '').toUpperCase();

const read = (collectionName: string) => listSiteRecordsForHandler({ db: {} as never, tenantId: 3, projectId: 7, collectionName });

beforeEach(() => {
  h.calls = 0;
  h.orderBy = [];
  h.payload = { title: 'Milk' };
  h.owned = true;
});

describe('listSiteRecordsForHandler — an email inside the payload (round 4, H1)', () => {
  it('regression: a converted read drops email and Email from the stored payload', async () => {
    h.payload = { title: 'Milk', email: 'ada@example.com', Email: 'ADA@example.com', EMAIL: 'x@y.z' };
    const result = await read('srv-todos');
    expect(result.records).toEqual([{ title: 'Milk', id: 1, createdAt: '2026-12-01T00:00:00.000Z' }]);
  });

  it('regression: a converted read drops every key that names an email, at any depth (round 5, L2)', async () => {
    h.payload = { title: 'Milk', contactEmail: 'a@b.c', user_email: 'd@e.f', 'e-mail': 'g@h.i', owner: { workEmail: 'j@k.l', name: 'Ada' }, tags: [{ e_mail: 'm@n.o', t: 1 }] };
    const result = await read('srv-todos');
    expect(result.records).toEqual([{ title: 'Milk', owner: { name: 'Ada' }, tags: [{ t: 1 }], id: 1, createdAt: '2026-12-01T00:00:00.000Z' }]);
  });

  it('an ordinary collection keeps its payload fields as they were', async () => {
    h.owned = false;
    h.payload = { title: 'Milk', Email: 'ADA@example.com' };
    const result = await read('signups');
    expect(result.records[0]).toMatchObject({ Email: 'ADA@example.com', email: 'ada@example.com' });
  });
});

describe('listSiteRecordsForHandler — collections conversion owns', () => {
  it('regression: a converted store reads back payload, id and createdAt — never the stored email (H1)', async () => {
    const result = await read('srv-todos');
    expect(result.records).toEqual([{ title: 'Milk', id: 1, createdAt: '2026-12-01T00:00:00.000Z' }]);
  });

  it('regression: a converted store reads oldest first, as the array it replaced did', async () => {
    await read('srv-todos');
    expect(h.orderBy.map(direction)).toEqual(['ASC']);
  });

  it('keeps an ordinary collection as it was: newest first, with the email', async () => {
    h.owned = false;
    const result = await read('signups');
    expect(h.orderBy.map(direction)).toEqual(['DESC']);
    expect(result.records[0]).toMatchObject({ email: 'ada@example.com' });
  });

  it('regression: a handler never binds a `srv-` NAME conversion did not create — refused from the loaded row, no further query (round 7, L6)', async () => {
    h.owned = false;
    h.payload = { title: 'Milk', contactEmail: 'a@b.c' };
    const result = await read('srv-signups');
    expect(result).toMatchObject({ collection: 'srv-signups', count: 0, records: [] });
    expect(result.error).toContain('not created by server conversion');
    expect(h.calls).toBe(1);
    expect(h.orderBy).toEqual([]);
  });
});
