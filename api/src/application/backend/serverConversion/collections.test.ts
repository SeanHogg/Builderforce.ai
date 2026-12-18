import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PgDialect } from 'drizzle-orm/pg-core';
import type { SQL } from 'drizzle-orm';

const h = vi.hoisted(() => ({
  docs: new Map<string, Record<string, unknown>>(),
  rows: [] as Array<{ name: string }>,
  site: null as { siteId: number } | null,
  inserted: [] as unknown[],
  selects: [] as unknown[],
  updates: [] as Array<{ set: unknown; where: unknown }>,
  siteError: null as Error | null,
  reported: vi.fn(),
}));

vi.mock('./serverHandlerDocs', () => ({
  readServerHandlerDocuments: vi.fn(async () => h.docs),
  readHandlerDocuments: vi.fn(async () => h.docs),
}));
vi.mock('../../ide/siteTraffic', () => ({ siteForProject: vi.fn(async () => { if (h.siteError) throw h.siteError; return h.site; }) }));
vi.mock('../../observability/caughtErrorReporter', () => ({ reportCaughtError: h.reported }));
vi.mock('../../ide/appsDatabase', () => ({
  appsDatabaseOf: () => ({
    select: () => ({ from: () => ({ where: async (w: unknown) => { h.selects.push(w); return h.rows; } }) }),
    insert: () => ({ values: (v: unknown[]) => ({ onConflictDoNothing: async () => { h.inserted.push(...v); } }) }),
    update: () => ({ set: (set: unknown) => ({ where: async (where: unknown) => { h.updates.push({ set, where }); } }) }),
  }),
}));

import { collectionsUsedBy, ensureConversionCollections, ensureConversionCollectionsQuietly, takenConversionCollections } from './collections';
import { documentHash } from './documentHash';

const args = { db: {} as never, bucket: {} as never, tenantId: 3, projectId: 7 };
const sqlOf = (where: unknown) => new PgDialect().sqlToQuery(where as SQL);

/** A live conversion handler: its source block records the hash of the document it carries. */
async function live(name: string, steps: unknown[]): Promise<void> {
  const content = { name, route: `/${name}`, method: 'GET', verify: 'none', steps, respond: { kind: 'empty' } };
  h.docs.set(name, { ...content, source: { file: 'server.ts', line: 1, bodyHash: 'b', by: 'rule', docHash: await documentHash(content) } });
}

beforeEach(() => {
  h.docs = new Map();
  h.rows = [];
  h.site = null;
  h.inserted = [];
  h.selects = [];
  h.updates = [];
  h.siteError = null;
  h.reported.mockClear();
});

describe('conversion-owned collections', () => {
  it('lists the srv- collections handler documents read or write, and only those', () => {
    expect(collectionsUsedBy([
      { steps: [{ kind: 'data', collection: 'srv-todos' }, { kind: 'data', collection: 'signups' }] },
      { steps: [{ kind: 'dataWrite', collection: 'srv-todos' }, { kind: 'dataWrite', collection: 'srv-notes' }] },
      { steps: 'not steps' },
    ])).toEqual([{ name: 'srv-notes', writes: true }, { name: 'srv-todos', writes: true }]);
  });

  it('regression: a srv- collection is taken unless its ROW says conversion created it — no workspace file decides (H1)', async () => {
    h.rows = [{ name: 'srv-signups' }];
    expect([...(await takenConversionCollections(args.db, 3, 7))]).toEqual(['srv-signups']);
    const { sql } = sqlOf(h.selects[0]);
    expect(sql).toContain('"created_by_conversion"');
  });

  it('regression: creates the live handlers’ collections as conversion-owned and opens public writes only on written ones (M1)', async () => {
    await live('srv-post-todos', [{ kind: 'dataWrite', id: 'w', collection: 'srv-todos', record: '{{body}}' }]);
    await live('srv-get-list', [{ kind: 'data', id: 'rows', collection: 'srv-list' }]);
    h.site = { siteId: 55 };
    h.rows = [{ name: 'srv-list' }, { name: 'srv-todos' }];
    await ensureConversionCollections(args);
    expect(h.inserted).toEqual([
      { siteId: 55, tenantId: 3, projectId: 7, name: 'srv-list', acceptsPublicWrites: false, createdByConversion: true },
      { siteId: 55, tenantId: 3, projectId: 7, name: 'srv-todos', acceptsPublicWrites: true, createdByConversion: true },
    ]);
    expect(h.updates.map((u) => u.set)).toEqual([{ acceptsPublicWrites: true }, { acceptsPublicWrites: false }]);
    expect(sqlOf(h.updates[0]!.where).params).toContain('srv-todos');
    expect(sqlOf(h.updates[1]!.where).params).toContain('srv-list');
  });

  it('regression: an owned collection no live handler writes stops accepting public writes', async () => {
    // The write route was removed; only a read of srv-todos is still live.
    await live('srv-get-todos', [{ kind: 'data', id: 'rows', collection: 'srv-todos' }]);
    h.site = { siteId: 55 };
    h.rows = [{ name: 'srv-todos' }];
    await ensureConversionCollections(args);
    expect(h.updates.map((u) => u.set)).toEqual([{ acceptsPublicWrites: false }]);
    const { sql, params } = sqlOf(h.updates[0]!.where);
    expect(sql).toContain('"created_by_conversion"');
    expect(params).toContain('srv-todos');
  });

  it('ignores a srv- handler a person edited — it is not conversion’s', async () => {
    h.docs.set('srv-get-mine', { name: 'srv-get-mine', steps: [{ kind: 'dataWrite', collection: 'srv-mine' }], source: { bodyHash: 'b', by: 'rule', docHash: 'not-this' } });
    h.site = { siteId: 55 };
    await ensureConversionCollections(args);
    expect(h.inserted).toEqual([]);
  });

  it('regression: a person-edited srv- handler that writes an owned collection keeps its public writes on (L4)', async () => {
    // Converted as a write route, then edited by hand: no longer conversion's, still live.
    h.docs.set('srv-post-todos', { name: 'srv-post-todos', steps: [{ kind: 'dataWrite', collection: 'srv-todos' }], source: { bodyHash: 'b', by: 'rule', docHash: 'edited' } });
    await live('srv-get-list', [{ kind: 'data', id: 'rows', collection: 'srv-list' }]);
    h.site = { siteId: 55 };
    h.rows = [{ name: 'srv-list' }, { name: 'srv-todos' }];
    await ensureConversionCollections(args);
    // Nothing is created for the edited handler — only the owned read's collection.
    expect(h.inserted).toEqual([{ siteId: 55, tenantId: 3, projectId: 7, name: 'srv-list', acceptsPublicWrites: false, createdByConversion: true }]);
    expect(h.updates.map((u) => u.set)).toEqual([{ acceptsPublicWrites: true }, { acceptsPublicWrites: false }]);
    expect(sqlOf(h.updates[0]!.where).params).toContain('srv-todos');
    expect(sqlOf(h.updates[0]!.where).params).not.toContain('srv-list');
    expect(sqlOf(h.updates[1]!.where).params).toContain('srv-list');
  });

  it('regression: an owned collection a person’s own (non-srv-) handler writes is not closed (L7)', async () => {
    // Conversion's read of srv-todos is live; the only write to it is a person's own handler.
    await live('srv-get-todos', [{ kind: 'data', id: 'rows', collection: 'srv-todos' }]);
    h.docs.set('add-todo', { name: 'add-todo', route: '/add', method: 'POST', steps: [{ kind: 'dataWrite', id: 'w', collection: 'srv-todos', record: '{{body}}' }] });
    h.site = { siteId: 55 };
    h.rows = [{ name: 'srv-todos' }];
    await ensureConversionCollections(args);
    // Nothing is created for the person's handler, and the collection stays open for it.
    expect(h.inserted).toEqual([{ siteId: 55, tenantId: 3, projectId: 7, name: 'srv-todos', acceptsPublicWrites: false, createdByConversion: true }]);
    expect(h.updates.map((u) => u.set)).toEqual([{ acceptsPublicWrites: true }]);
    expect(sqlOf(h.updates[0]!.where).params).toContain('srv-todos');
  });

  it('a non-srv- handler never makes conversion create a collection, even with a matching source block', async () => {
    await live('add-note', [{ kind: 'dataWrite', id: 'w', collection: 'srv-notes', record: '{{body}}' }]);
    h.site = { siteId: 55 };
    await ensureConversionCollections(args);
    expect(h.inserted).toEqual([]);
  });

  it('regression: the best-effort sync REPORTS a failure instead of swallowing it (M6)', async () => {
    h.siteError = new Error('apps db down');
    await expect(ensureConversionCollectionsQuietly(args)).resolves.toBeUndefined();
    expect(h.reported).toHaveBeenCalledWith(h.siteError, expect.objectContaining({ operation: 'ensureConversionCollections' }));
  });

  it('does nothing before the project has a site', async () => {
    await live('srv-post-todos', [{ kind: 'dataWrite', id: 'w', collection: 'srv-todos', record: '{{body}}' }]);
    await ensureConversionCollections(args);
    expect(h.inserted).toEqual([]);
    expect(h.updates).toEqual([]);
  });
});
