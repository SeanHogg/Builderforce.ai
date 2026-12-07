import { describe, expect, it, vi } from 'vitest';
import { PgDialect } from 'drizzle-orm/pg-core';
import type { Env } from '../../env';
import { R2_TENANT_PREFIXES, TENANT_STORAGE_REGISTRY, type TenantStorageEntry } from './tenantStorageRegistry';
import { connectionMeasureSql, entryMeasureSql, measureR2Bytes, measureTenantStorage } from './tenantStorageMeasure';

const dialect = new PgDialect();
const render = (query: Parameters<PgDialect['sqlToQuery']>[0]) => dialect.sqlToQuery(query);

const direct: TenantStorageEntry = { key: 'error_events', relation: 'error_events', connection: 'primary', join: { kind: 'direct', tenantColumn: 'tenant_id' } };
const viaParent: TenantStorageEntry = {
  key: 'brain_chat_messages', relation: 'brain_chat_messages', connection: 'primary',
  join: { kind: 'parent', foreignKey: 'chat_id', parentRelation: 'brain_chats', parentKey: 'id', tenantColumn: 'tenant_id' },
};

describe('TENANT_STORAGE_REGISTRY', () => {
  it('has unique keys and only safe identifiers', () => {
    const keys = TENANT_STORAGE_REGISTRY.map((entry) => entry.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const entry of TENANT_STORAGE_REGISTRY) {
      expect(() => entryMeasureSql(entry, [1])).not.toThrow();
    }
  });

  it('covers the append-only writers the cap protects', () => {
    const relations = TENANT_STORAGE_REGISTRY.map((entry) => entry.relation);
    for (const required of ['brain_chat_messages', 'creation_session_events', 'error_events', 'feedback_submissions', 'replay_recordings']) {
      expect(relations).toContain(required);
    }
  });

  it('joins chat messages and canvas events to their PARENT\'s tenant, not a column of their own', () => {
    const byKey = new Map(TENANT_STORAGE_REGISTRY.map((entry) => [entry.key, entry]));
    expect(byKey.get('brain_chat_messages')?.join).toMatchObject({ kind: 'parent', parentRelation: 'brain_chats', foreignKey: 'chat_id' });
    expect(byKey.get('creation_session_events')?.join).toMatchObject({ kind: 'parent', parentRelation: 'creation_sessions', foreignKey: 'session_id' });
  });
});

describe('entryMeasureSql', () => {
  it('sums pg_column_size grouped by the relation\'s own tenant column', () => {
    const { sql: text, params } = render(entryMeasureSql(direct, [3, 4]));
    expect(text).toContain('SUM(pg_column_size(t.*))');
    expect(text).toContain('FROM "error_events" t');
    expect(text).toContain('GROUP BY t."tenant_id"');
    expect(params).toEqual(expect.arrayContaining(['error_events', 3, 4]));
  });

  it('joins a child to its parent and groups by the PARENT\'s tenant column', () => {
    const { sql: text } = render(entryMeasureSql(viaParent, [9]));
    expect(text).toContain('FROM "brain_chat_messages" t JOIN "brain_chats" p ON p."id" = t."chat_id"');
    expect(text).toContain('GROUP BY p."tenant_id"');
  });

  it('refuses an identifier that is not a plain relation name', () => {
    const hostile: TenantStorageEntry = { ...direct, relation: 'error_events"; drop table users; --' };
    expect(() => entryMeasureSql(hostile, [1])).toThrow(/Unsafe storage-registry identifier/);
  });
});

describe('connectionMeasureSql', () => {
  it('sends ONE statement per endpoint: a UNION ALL over every relation, not one query each', () => {
    const { sql: text } = render(connectionMeasureSql([direct, viaParent], [1, 2])!);
    expect(text.match(/UNION ALL/g)).toHaveLength(1);
    expect(text.match(/SELECT/g)).toHaveLength(2);
  });

  it('is null with nothing to measure', () => {
    expect(connectionMeasureSql([], [1])).toBeNull();
    expect(connectionMeasureSql([direct], [])).toBeNull();
  });
});

/** A bucket whose every prefix lists the same pages: the page counter is per prefix, as a real listing is. */
const bucket = (pages: Array<Array<{ size: number }>>) => {
  const calls = new Map<string, number>();
  return {
    list: vi.fn(async ({ prefix }: { prefix: string }) => {
      const call = calls.get(prefix) ?? 0;
      const objects = pages[Math.min(call, pages.length - 1)] ?? [];
      const truncated = call < pages.length - 1;
      calls.set(prefix, call + 1);
      return { objects, truncated, cursor: truncated ? `c${call + 1}` : undefined };
    }),
  };
};

describe('measureR2Bytes', () => {
  it('sums object sizes across pages and prefixes', async () => {
    const r2 = bucket([[{ size: 10 }, { size: 20 }], [{ size: 5 }]]);
    const total = await measureR2Bytes({ UPLOADS: r2 } as unknown as Env, 7);
    // Two prefixes, each reading the same two fake pages (35 bytes).
    expect(total).toBe(35 * R2_TENANT_PREFIXES.length);
    expect(r2.list).toHaveBeenCalledWith(expect.objectContaining({ prefix: '7/' }));
    expect(r2.list).toHaveBeenCalledWith(expect.objectContaining({ prefix: 'replay/t7/' }));
  });

  it('is zero with no bucket bound', async () => {
    await expect(measureR2Bytes({} as Env, 7)).resolves.toBe(0);
  });
});

describe('measureTenantStorage', () => {
  it('sums rows per tenant across both endpoints in one statement each, and adds R2 bytes', async () => {
    const primaryExecute = vi.fn(async () => ({ rows: [
      { key: 'error_events', tenant_id: 1, bytes: '100' },
      { key: 'brain_chat_messages', tenant_id: 1, bytes: 50 },
      { key: 'error_events', tenant_id: 2, bytes: 7 },
    ] }));
    const core = { execute: primaryExecute } as never;
    const registry: TenantStorageEntry[] = [direct, viaParent];
    const measured = await measureTenantStorage({ UPLOADS: bucket([[{ size: 1 }]]) } as unknown as Env, core, [1, 2, 3], registry);

    expect(primaryExecute).toHaveBeenCalledTimes(1);
    expect(measured.get(1)).toMatchObject({ byKey: { error_events: 100, brain_chat_messages: 50 } });
    expect(measured.get(1)?.bytes).toBe(150 + measured.get(1)!.r2Bytes);
    expect(measured.get(2)?.byKey).toEqual({ error_events: 7 });
    // A tenant with nothing stored is still reported, so a row is recorded for it.
    expect(measured.get(3)?.byKey).toEqual({});
    expect(measured.get(3)?.bytes).toBe(measured.get(3)!.r2Bytes);
  });
});
