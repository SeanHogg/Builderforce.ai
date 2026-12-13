/**
 * Retention at COMPACTION time (2026-12-13): rows a new base no longer needs are left out of it.
 *
 * ONE place, DATA not branches: a host passes a table of {@link RetentionRule}s and the fold writes the result as the
 * new base. A rule says which rows of an entity type it governs (`applies`), how long they live (`maxAgeDays`) and
 * whether the server has to have them first (`sync`). Pure: the host publishes the pruned snapshot, then applies the
 * returned `dropped` ids to its own memory (a `deletedRecords` delta) so the window matches the file.
 *
 * A row is NEVER dropped when:
 *   - it has a pending event (its sync is not finished);
 *   - its rule is `synced` and the server has not imported it (no mapping at server version ≥ 1) — so an unsynced or
 *     unbound row is kept for the day it binds;
 *   - it is a partitioned row (a stub of the same id is in the snapshot: its rows live in a partition, not here);
 *   - it is younger than the rule's window, or its time cannot be read.
 */

import type { LocalFirstSnapshot } from './storeContract.js';
import type { LocalEntityType, LocalRecord } from './records.js';
import { importedRowKeys, pendingRowKeys } from './journalRules.js';
import { recordKey } from './recordKey.js';

export interface RetentionRule {
  readonly entityType: LocalEntityType;
  /** Which rows of the type the rule governs (default: all). The first matching rule of a row decides. */
  readonly applies?: (row: LocalRecord) => boolean;
  /** A row older than this many days (by `updatedAt`, else `occurredAt`) may be dropped. */
  readonly maxAgeDays: number;
  /** `device-only`: never synced, age alone decides. `synced`: the server must have imported it first. */
  readonly sync: 'device-only' | 'synced';
}

/** A row left out, with the version it had when judged: the host deletes its own copy only if it is still THAT version. */
export interface DroppedRow {
  readonly entityType: LocalEntityType;
  readonly id: string;
  readonly version: number;
  readonly updatedAt: string;
}

export interface RetentionResult<S> {
  readonly snapshot: S;
  /** The rows left out, for the host to drop from its own state once the base is published (see {@link DroppedRow}). */
  readonly dropped: readonly DroppedRow[];
}

const DAY_MS = 86_400_000;

export function applyJournalRetention<S extends Pick<LocalFirstSnapshot, 'records' | 'stubs' | 'events' | 'mappings'>>(
  snapshot: S,
  rules: readonly RetentionRule[],
  now: Date,
): RetentionResult<S> {
  if (rules.length === 0 || snapshot.records.length === 0) return { snapshot, dropped: [] };
  const governed = new Set<string>(rules.map((rule) => rule.entityType));
  if (!snapshot.records.some((row) => governed.has(row.entityType))) return { snapshot, dropped: [] };
  const imported = importedRowKeys(snapshot.mappings);
  const pending = pendingRowKeys(snapshot.events);
  const stubbed = new Set((snapshot.stubs ?? []).map((stub) => recordKey(stub.entityType, stub.id)));
  const nowMs = now.getTime();
  const dropped: DroppedRow[] = [];
  const kept = snapshot.records.filter((row) => {
    if (!governed.has(row.entityType)) return true;
    const rule = rules.find((candidate) => candidate.entityType === row.entityType && (candidate.applies?.(row) ?? true));
    if (!rule) return true;
    const key = recordKey(row.entityType, row.id);
    if (pending.has(key) || stubbed.has(key)) return true;
    if (rule.sync === 'synced' && !imported.has(key)) return true;
    const at = Date.parse(row.updatedAt || row.occurredAt);
    if (!Number.isFinite(at) || nowMs - at < rule.maxAgeDays * DAY_MS) return true;
    dropped.push({ entityType: row.entityType, id: row.id, version: row.version, updatedAt: row.updatedAt });
    return false;
  });
  return dropped.length === 0 ? { snapshot, dropped } : { snapshot: { ...snapshot, records: kept }, dropped };
}
