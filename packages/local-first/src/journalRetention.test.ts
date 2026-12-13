import { describe, expect, it } from 'vitest';
import { applyJournalRetention, type RetentionRule } from './journalRetention.js';
import { newLocalRecord } from './store.js';
import type { EntityDestination, JournalEvent, LocalEntityType, LocalRecord, ServerMapping } from './records.js';

const BOUND: EntityDestination = { kind: 'bound', platformInstance: 'https://example.test', tenantId: '1' };
const NOW = new Date('2026-12-13T00:00:00.000Z');
const OLD = '2026-09-01T00:00:00.000Z';
const FRESH = '2026-12-12T00:00:00.000Z';

const row = (entityType: LocalEntityType, id: string, at: string, over: Partial<LocalRecord> = {}): LocalRecord =>
  ({ ...newLocalRecord({ id, entityType, payload: {}, deviceId: 'd' }), occurredAt: at, updatedAt: at, destination: BOUND, ...over });
const mapping = (entityType: LocalEntityType, id: string, serverVersion = 1): ServerMapping =>
  ({ destination: BOUND, entityType, clientEntityId: id, syncId: 1, serverId: '1', serverVersion } as ServerMapping);
const event = (entityType: LocalEntityType, id: string): JournalEvent => ({
  eventId: `e-${id}`, clientEntityId: id, entityType, operation: 'import', destination: BOUND, dependsOn: [], payload: null,
  payloadHash: 'h', localSequence: 1, schemaVersion: 1, occurredAt: OLD,
} as JournalEvent);
const facts = (records: LocalRecord[], over: { events?: JournalEvent[]; mappings?: ServerMapping[] } = {}) =>
  ({ records, stubs: [], events: over.events ?? [], mappings: over.mappings ?? [] });

const DEVICE_ONLY: RetentionRule = { entityType: 'run-outcome', maxAgeDays: 30, sync: 'device-only' };
const SYNCED: RetentionRule = { entityType: 'usage', maxAgeDays: 30, sync: 'synced' };

describe('applyJournalRetention', () => {
  it('drops a device-only row past its window and keeps a younger one', () => {
    const result = applyJournalRetention(facts([row('run-outcome', 'old', OLD), row('run-outcome', 'new', FRESH)]), [DEVICE_ONLY], NOW);
    expect(result.snapshot.records.map((r) => r.id)).toEqual(['new']);
    expect(result.dropped).toEqual([{ entityType: 'run-outcome', id: 'old', version: 1, updatedAt: OLD }]);
  });

  it('keeps a synced-rule row until the server imported it, and drops it after', () => {
    const unsynced = applyJournalRetention(facts([row('usage', 'u', OLD)]), [SYNCED], NOW);
    expect(unsynced.dropped).toEqual([]);
    const boundOnly = applyJournalRetention(facts([row('usage', 'u', OLD)], { mappings: [mapping('usage', 'u', 0)] }), [SYNCED], NOW);
    expect(boundOnly.dropped).toEqual([]);
    const imported = applyJournalRetention(facts([row('usage', 'u', OLD)], { mappings: [mapping('usage', 'u')] }), [SYNCED], NOW);
    expect(imported.dropped).toEqual([{ entityType: 'usage', id: 'u', version: 1, updatedAt: OLD }]);
  });

  it('never drops a row with a pending event, nor a partitioned row (its stub is present)', () => {
    const pending = applyJournalRetention(facts([row('run-outcome', 'p', OLD)], { events: [event('run-outcome', 'p')] }), [DEVICE_ONLY], NOW);
    expect(pending.dropped).toEqual([]);
    const stubbed = { ...facts([row('run-outcome', 's', OLD)]), stubs: [{ entityType: 'run-outcome', id: 's' }] } as never;
    expect(applyJournalRetention(stubbed, [DEVICE_ONLY], NOW).dropped).toEqual([]);
  });

  it('the first rule whose `applies` matches decides; a type with no rule is untouched', () => {
    const rules: RetentionRule[] = [
      { entityType: 'run-outcome', applies: (r) => r.id.startsWith('x'), maxAgeDays: 1, sync: 'device-only' },
      { entityType: 'run-outcome', maxAgeDays: 100000, sync: 'device-only' },
    ];
    const result = applyJournalRetention(facts([row('run-outcome', 'x1', OLD), row('run-outcome', 'y1', OLD), row('message', 'm', OLD)]), rules, NOW);
    expect(result.snapshot.records.map((r) => r.id)).toEqual(['y1', 'm']);
  });

  it('returns the very snapshot when nothing is dropped, and ignores an unreadable time', () => {
    const snapshot = facts([row('run-outcome', 'bad', 'not-a-date', { updatedAt: '' })]);
    const result = applyJournalRetention(snapshot, [DEVICE_ONLY], NOW);
    expect(result.snapshot).toBe(snapshot);
  });

  it('regression: a GOVERNED synced-rule row that is unsynced, unbound-only or pending is never dropped; only the imported, settled one is', () => {
    const records = [row('usage', 'unsynced', OLD), row('usage', 'boundOnly', OLD), row('usage', 'pending', OLD), row('usage', 'settled', OLD), row('run-outcome', 'expired', OLD)];
    const result = applyJournalRetention(facts(records, {
      mappings: [mapping('usage', 'boundOnly', 0), mapping('usage', 'pending'), mapping('usage', 'settled')],
      events: [event('usage', 'pending')],
    }), [SYNCED, DEVICE_ONLY], NOW);
    expect(result.dropped.map((d) => d.id).sort()).toEqual(['expired', 'settled']);
    expect(result.snapshot.records.map((r) => r.id)).toEqual(['unsynced', 'boundOnly', 'pending']);
  });
});
