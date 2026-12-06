import { describe, expect, it } from 'vitest';
import { buildDatabase, type Db } from '../../infrastructure/database/connection';
import { DAY_MS } from '../../domain/shared/time';
import { SOFT_DELETE_PURGE_AFTER_DAYS, SOFT_DELETE_RULES } from '../storage/tenantStorageRegistry';
import type { PurgeStatement } from './boundedPurge';
import { runSoftDeletePurge, softDeletePurgeStatements } from './softDeletePurge';

const realDb = buildDatabase({ NEON_DATABASE_URL: 'postgresql://user:pw@localhost/db' } as Parameters<typeof buildDatabase>[0]);
const toSQL = (s: PurgeStatement) => (s as unknown as { toSQL(): { sql: string; params: unknown[] } }).toSQL();
const NOW = new Date('2026-12-15T12:00:00.000Z');
const cutoffIso = (days: number) => new Date(NOW.getTime() - days * DAY_MS).toISOString();

describe('softDeletePurgeStatements', () => {
  it('regression: soft-deleted chats and canvas sessions older than 7 days are hard-purged', () => {
    const statements = softDeletePurgeStatements(realDb, NOW);
    expect(statements.map((s) => s.name).sort()).toEqual(['brain_chats@soft_deleted', 'creation_sessions@soft_deleted']);

    const chats = toSQL(statements.find((s) => s.name.startsWith('brain_chats'))!.statement);
    expect(chats.sql).toContain('delete from "brain_chats"');
    expect(chats.sql).toContain('brain_chats.deleted_at IS NOT NULL');
    expect(chats.sql).toContain('brain_chats.deleted_at <');
    expect(chats.params).toContain(cutoffIso(SOFT_DELETE_PURGE_AFTER_DAYS));

    const sessions = toSQL(statements.find((s) => s.name.startsWith('creation_sessions'))!.statement);
    expect(sessions.sql).toContain(`creation_sessions.status = 'deleted'`);
    expect(sessions.sql).toContain('creation_sessions.archived_at <');
    expect(sessions.params).toContain(cutoffIso(7));
  });

  it('regression: an archived (not deleted) chat is never purged', () => {
    const chats = toSQL(softDeletePurgeStatements(realDb, NOW).find((s) => s.name.startsWith('brain_chats'))!.statement);
    expect(chats.sql).not.toContain('is_archived');
    expect(chats.sql).toContain('deleted_at IS NOT NULL'); // a null deleted_at never matches, whatever is_archived says
  });

  it('regression: a deleted chat is purged after 7 days', () => {
    const chats = toSQL(softDeletePurgeStatements(realDb, NOW).find((s) => s.name.startsWith('brain_chats'))!.statement);
    expect(chats.sql).toContain('brain_chats.deleted_at <');
    expect(chats.params).toContain(cutoffIso(7));
  });

  it('is bounded like every purge (ctid subquery with a limit)', () => {
    for (const { statement } of softDeletePurgeStatements(realDb, NOW)) {
      const { sql: text } = toSQL(statement);
      expect(text).toContain('ctid');
      expect(text).toContain('limit');
    }
  });

  it('purges exactly what the storage measure forgives: one statement per registry rule', () => {
    expect(softDeletePurgeStatements(realDb, NOW)).toHaveLength(Object.keys(SOFT_DELETE_RULES).length);
  });

  it('honours a different grace period', () => {
    const [first] = softDeletePurgeStatements(realDb, NOW, 30);
    expect(toSQL(first!.statement).params).toContain(cutoffIso(30));
  });
});

describe('runSoftDeletePurge', () => {
  it('sends both deletes in ONE batched round trip', async () => {
    const batches: unknown[][] = [];
    const db = Object.assign(Object.create(realDb) as Db, { batch: async (items: unknown[]) => { batches.push(items); return []; } });
    const failures: string[] = [];
    const result = await runSoftDeletePurge(db, NOW, (name) => failures.push(name));
    expect(failures).toEqual([]);
    expect(result).toEqual({ statements: 2 });
    expect(batches).toHaveLength(1);
    expect(batches[0]).toHaveLength(2);
  });
});
