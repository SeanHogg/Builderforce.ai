/**
 * Soft-deleted rows are not the tenant's stored data: the measure skips them (registry rule), so a
 * delete frees space at the next measurement.
 */
import { describe, expect, it } from 'vitest';
import { PgDialect } from 'drizzle-orm/pg-core';
import {
  SOFT_DELETE_PURGE_AFTER_DAYS,
  SOFT_DELETE_RULES,
  TENANT_STORAGE_REGISTRY,
  type TenantStorageEntry,
} from './tenantStorageRegistry';
import { connectionMeasureSql, entryMeasureSql } from './tenantStorageMeasure';

const dialect = new PgDialect();
const text = (entry: TenantStorageEntry) => dialect.sqlToQuery(entryMeasureSql(entry, [5])).sql;
const entry = (key: string) => TENANT_STORAGE_REGISTRY.find((e) => e.key === key) as TenantStorageEntry;

describe('SOFT_DELETE_RULES', () => {
  it('names a rule for chats and for canvas sessions, with a stamp column that dates the delete', () => {
    expect(Object.keys(SOFT_DELETE_RULES).sort()).toEqual(['brain_chats', 'creation_sessions']);
    expect(SOFT_DELETE_RULES.brain_chats!.stampColumn).toBe('deleted_at');
    expect(SOFT_DELETE_RULES.creation_sessions!.stampColumn).toBe('archived_at');
    expect(SOFT_DELETE_PURGE_AFTER_DAYS).toBe(7);
  });

  it('only ever names a relation the registry measures', () => {
    const relations = new Set(TENANT_STORAGE_REGISTRY.map((e) => e.relation));
    for (const relation of Object.keys(SOFT_DELETE_RULES)) expect(relations.has(relation)).toBe(true);
  });

  it('regression: an archived (not deleted) chat is not forgiven by the measure: the rule keys on deleted_at only', () => {
    const rule = SOFT_DELETE_RULES.brain_chats!.deleted('c');
    expect(rule).toBe('c.deleted_at IS NOT NULL');
    expect(rule).not.toContain('is_archived');
  });
});

describe('regression: the storage measure excludes soft-deleted rows', () => {
  it('drops deleted chats (and only those) from the chat relation itself', () => {
    expect(text(entry('brain_chats'))).toContain('AND NOT (t.deleted_at IS NOT NULL)');
    expect(text(entry('brain_chats'))).not.toContain('is_archived');
  });

  it('drops a deleted chat\'s messages through the PARENT, not a column of their own', () => {
    expect(text(entry('brain_chat_messages'))).toContain('AND NOT (p.deleted_at IS NOT NULL)');
  });

  it('drops deleted canvas sessions and every child hanging off them', () => {
    expect(text(entry('creation_sessions'))).toContain(`AND NOT (t.status = 'deleted')`);
    for (const key of ['creation_session_objects', 'creation_session_connections', 'creation_session_events', 'creation_session_snapshots', 'creation_session_timeline']) {
      expect(text(entry(key)), key).toContain(`AND NOT (p.status = 'deleted')`);
    }
  });

  it('leaves every relation that has no soft-delete rule untouched', () => {
    for (const key of ['error_events', 'feedback_submissions', 'replay_recordings', 'brain_chat_steps']) {
      expect(text(entry(key)), key).not.toContain('AND NOT (');
    }
    // ide_datasets joins to `projects`, which has no rule.
    expect(text(entry('ide_datasets'))).not.toContain('AND NOT (');
  });

  it('keeps one statement per endpoint (the filter adds no query)', () => {
    const sqlText = dialect.sqlToQuery(connectionMeasureSql(TENANT_STORAGE_REGISTRY.filter((e) => e.connection === 'primary'), [5, 6])!).sql;
    expect(sqlText.match(/UNION ALL/g)).toHaveLength(TENANT_STORAGE_REGISTRY.filter((e) => e.connection === 'primary').length - 1);
  });
});
