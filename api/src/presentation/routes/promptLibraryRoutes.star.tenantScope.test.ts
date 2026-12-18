/**
 * Starring a prompt is a write to the entry row (its star counter), so it carries
 * the entry's visibility rule: only a public entry, or one the caller's own tenant
 * owns, can be starred or unstarred. Anything else answers like a missing id.
 */
import { describe, expect, it, vi } from 'vitest';

vi.mock('../middleware/authMiddleware', () => ({
  authMiddleware: async (c: any, next: any) => { c.set('tenantId', 7); c.set('userId', 'user-7'); await next(); },
  requireRole: () => async (_c: any, next: any) => next(),
}));

import { Hono } from 'hono';
import { PgDialect } from 'drizzle-orm/pg-core';
import type { SQL } from 'drizzle-orm';
import { createPromptLibraryRoutes } from './promptLibraryRoutes';
import { fakeDb } from '../../../test/fakeDb';
import type { Db } from '../../infrastructure/database/connection';

const dialect = new PgDialect();
const render = (where: unknown) => dialect.sqlToQuery(where as SQL);

function app(db: ReturnType<typeof fakeDb>) {
  const root = new Hono();
  root.route('/api/prompts', createPromptLibraryRoutes(db as unknown as Db));
  return root;
}

const ENTRY = '00000000-0000-0000-0000-000000000001';

describe('prompt star visibility', () => {
  it('regression: starring an entry the caller cannot see (another tenant, not public) is a 404 with no write', async () => {
    const db = fakeDb([[]]); // visibility lookup finds nothing
    const res = await app(db).request(`/api/prompts/${ENTRY}/star`, { method: 'POST' });
    expect(res.status).toBe(404);
    expect(db.calls.map((c) => c.kind)).toEqual(['select']);
    const q = render(db.calls[0]!.where);
    expect(q.sql).toContain('"prompt_library_entries"."visibility" =');
    expect(q.sql).toContain('"prompt_library_entries"."tenant_id" =');
    expect(q.params).toContain(7);
    expect(q.params).toContain('public');
  });

  it('regression: the star-count update is limited to public or own-tenant entries', async () => {
    const db = fakeDb([[{ id: ENTRY }], [{ entryId: ENTRY }], []]);
    const res = await app(db).request(`/api/prompts/${ENTRY}/star`, { method: 'POST' });
    expect(res.status).toBe(200);
    const update = db.calls.find((c) => c.kind === 'update');
    expect(update).toBeDefined();
    const q = render(update!.where);
    expect(q.sql).toContain('"prompt_library_entries"."tenant_id" =');
    expect(q.sql).toContain('"prompt_library_entries"."visibility" =');
    expect(q.params).toContain(7);
  });

  it('regression: the unstar decrement is limited to public or own-tenant entries', async () => {
    const db = fakeDb([[{ entryId: ENTRY }], []]);
    const res = await app(db).request(`/api/prompts/${ENTRY}/star`, { method: 'DELETE' });
    expect(res.status).toBe(200);
    const update = db.calls.find((c) => c.kind === 'update');
    expect(update).toBeDefined();
    const q = render(update!.where);
    expect(q.sql).toContain('"prompt_library_entries"."tenant_id" =');
    expect(q.params).toContain(7);
  });
});
