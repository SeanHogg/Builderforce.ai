import { describe, expect, it, vi } from 'vitest';

vi.mock('./siteTicketBridge', () => ({ raiseTicketForSiteRecord: vi.fn() }));

import { submitSiteRecord } from './siteData';
import { fakeDb } from '../../../test/fakeDb';
import type { Db } from '../../infrastructure/database/connection';

/** A collection row as `submitSiteRecord` loads it; open for writes unless a test says otherwise. */
const row = (createdByConversion: boolean) => ({
  id: 3, acceptsPublicWrites: true, audienceId: null, dailyWriteCap: 0, tenantId: 7, projectId: 9, raisesTickets: false, createdByConversion,
});

const submit = (db: ReturnType<typeof fakeDb>, collectionName: string, origin?: 'public' | 'handler') =>
  submitSiteRecord({ db: db as unknown as Db, siteId: 1, tenantId: 7, collectionName, body: { title: 'Milk' }, ...(origin ? { origin } : {}) });

describe('submitSiteRecord — collections server conversion owns', () => {
  it('regression: the public form endpoint cannot write a conversion-owned collection, even while it accepts writes (round 7, M5)', async () => {
    const db = fakeDb([[row(true)]]);
    await expect(submit(db, 'srv-todos')).resolves.toEqual({ ok: false, status: 404, error: 'Unknown collection.' });
    expect(db.calls.some((c) => c.kind === 'insert')).toBe(false);
  });

  it('regression: an explicit public origin is refused the same way (M5)', async () => {
    const db = fakeDb([[row(true)]]);
    await expect(submit(db, 'srv-todos', 'public')).resolves.toMatchObject({ ok: false, status: 404 });
  });

  it('a handler write to a conversion-owned collection is stored', async () => {
    const db = fakeDb([[row(true)], [{ count: 0 }], [{ id: 42 }]]);
    await expect(submit(db, 'srv-todos', 'handler')).resolves.toMatchObject({ ok: true, recordId: 42 });
    expect(db.calls.some((c) => c.kind === 'insert')).toBe(true);
  });

  it('regression: a handler write to a `srv-` collection conversion did NOT create is refused, from the row already loaded (round 7, L6)', async () => {
    const db = fakeDb([[row(false)]]);
    const result = await submit(db, 'srv-signups', 'handler');
    expect(result).toMatchObject({ ok: false, status: 404 });
    expect(!result.ok && result.error).toContain('not created by server conversion');
    expect(db.calls.map((c) => c.kind)).toEqual(['select']);
  });

  it('keeps an ordinary collection as it was, for a form post and a handler alike', async () => {
    const form = fakeDb([[row(false)], [{ count: 0 }], [{ id: 5 }]]);
    await expect(submit(form, 'signups')).resolves.toMatchObject({ ok: true, recordId: 5 });
    const handler = fakeDb([[row(false)], [{ count: 0 }], [{ id: 6 }]]);
    await expect(submit(handler, 'signups', 'handler')).resolves.toMatchObject({ ok: true, recordId: 6 });
  });

  it('a person’s own `srv-` collection still takes form posts', async () => {
    const db = fakeDb([[row(false)], [{ count: 0 }], [{ id: 8 }]]);
    await expect(submit(db, 'srv-signups')).resolves.toMatchObject({ ok: true, recordId: 8 });
  });

  it('a closed collection is refused to a handler too', async () => {
    const db = fakeDb([[{ ...row(true), acceptsPublicWrites: false }]]);
    await expect(submit(db, 'srv-todos', 'handler')).resolves.toEqual({ ok: false, status: 404, error: 'Unknown collection.' });
  });
});
