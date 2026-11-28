/**
 * Shared test fixture: an in-memory fake of the Drizzle `Db` for the stale-execution reaper tests
 * (staleExecutionReaper / pausedRunReaper / reaperChatNarration .test.ts), shared rather
 * than copied three times so the three fakes cannot drift apart.
 *
 * It speaks the reaper's statement shapes:
 *   • `db.execute` — the one-statement idle probe (../staleExecutionProbe.ts); reports
 *     `script.probe()` so a test chooses which sweeps run.
 *   • `db.select(...).from(...)[.innerJoin(...)].where(...)[.orderBy(...)][.limit(...)]`
 *     — the bounded cloud-candidate pull (projects `open_pr_count`) and failStaleBatch's
 *     `id IN (SELECT … LIMIT 100)` subquery (anything else → no rows).
 *   • `db.update(...).set(...).where(...)[.returning(...)]` — routed through
 *     `script.onUpdate(set, params)`, where `params` are the WHERE's bound parameters in
 *     order. Each sweep binds its own status first (`'running'`, `'pending'/'submitted'`,
 *     `'paused'`); a single cloud fail binds the execution id first.
 *   • `db.delete(...).where(...)`, `db.insert(...).values(...)` — reported to hooks.
 *
 * Every statement kind is appended to `script.calls` so a test can assert e.g. that an
 * idle tick issues the probe only.
 */
import type { SQL } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';

type Row = Record<string, unknown>;

export interface ProbeRow {
  host_running: unknown;
  cloud_running: unknown;
  queued: unknown;
  paused: unknown;
  park_age: unknown;
  /** Whether any pending / submitted / running execution exists (the reaper's re-signal arm). */
  live_runs?: unknown;
  late_steer_retries?: unknown;
  dropped_handoff?: unknown;
}

export interface ReaperFakeDbScript {
  /** The idle probe's single row. Default: only `cloud_running`, when candidates exist. */
  probe: () => ProbeRow;
  /** Rows the stale cloud-candidate SELECT returns. */
  candidates: Row[];
  /** Rows the stale HOST-candidate SELECT returns (fleet-failover tests). */
  hostCandidates: Row[];
  /** Rows observed between a recorded cloud handoff and its first tick. */
  handoffCandidates: Row[];
  /** Hosts `pickFailoverHost` sees as online failover targets: their ids. */
  onlineHosts: number[];
  /** Statement kinds issued, in order: execute | candidates | hosts | select | update | delete | insert. */
  calls: string[];
  /** Rows an UPDATE returns. Default: none. */
  onUpdate: (set: Row, params: unknown[], predicate: string) => Row[];
  onDelete: (params: unknown[]) => void;
  onInsert: (values: Row) => void;
}

export function newReaperFakeDbScript(overrides: Partial<ReaperFakeDbScript> = {}): ReaperFakeDbScript {
  const script: ReaperFakeDbScript = {
    probe: () => ({ host_running: script.hostCandidates.length > 0, cloud_running: script.candidates.length > 0, queued: false, paused: false, park_age: false }),
    candidates: [],
    hostCandidates: [],
    handoffCandidates: [],
    onlineHosts: [],
    calls: [],
    onUpdate: () => [],
    onDelete: () => {},
    onInsert: () => {},
    ...overrides,
  };
  return script;
}

const dialect = new PgDialect();
/** Bound parameters of a Drizzle WHERE clause, in order. */
export function paramsOf(where: unknown): unknown[] {
  return where ? dialect.sqlToQuery(where as SQL).params : [];
}

/** A builder leaf awaitable directly, via `.returning()`, and with `.catch()` attached. */
function leaf<T>(rows: T[]) {
  return {
    returning: () => Promise.resolve(rows),
    then: <R1, R2>(ok?: ((v: T[]) => R1 | PromiseLike<R1>) | null, err?: ((e: unknown) => R2 | PromiseLike<R2>) | null) =>
      Promise.resolve(rows).then(ok, err),
    catch: <R>(err?: ((e: unknown) => R | PromiseLike<R>) | null) => Promise.resolve(rows).catch(err),
  };
}

/** A SELECT `.where()` result: awaitable directly and through `.orderBy()` / `.limit()`. */
function selectResult(rows: Row[]) {
  const p = Promise.resolve(rows);
  const limited = Object.assign(Promise.resolve(rows), { limit: () => p });
  return Object.assign(Promise.resolve(rows), { limit: () => p, orderBy: () => limited });
}

export function createReaperFakeDb(script: ReaperFakeDbScript) {
  return {
    execute: () => {
      script.calls.push('execute');
      return Promise.resolve({ rows: [script.probe()] });
    },
    select: (fields: Record<string, unknown> = {}) => {
      const kind = 'open_pr_count' in fields ? 'candidates' : 'task_title' in fields ? 'hostCandidates' : 'select';
      script.calls.push(kind);
      const where = () => {
        if (kind === 'candidates') return selectResult(script.candidates);
        if (kind === 'hostCandidates') return selectResult(script.hostCandidates);
        if ('payload' in fields && 'updated_at' in fields && 'status' in fields) return selectResult(script.handoffCandidates);
        // 'select': either the failover-host target query (FROM agent_hosts, no fields of
        // interest beyond id) or an intent/other read — answer onlineHosts for the host probe.
        return selectResult(script.onlineHosts.map((id) => ({ id })));
      };
      return { from: () => ({ where, innerJoin: () => ({ where }) }) };
    },
    selectDistinct: (fields: Row) => {
      if ('tenantId' in fields) script.calls.push('late-steer-retries');
      return { from: () => ({ where: () => selectResult([]) }) };
    },
    update: () => {
      script.calls.push('update');
      return {
        set: (set: Row) => ({
          where: (cond: unknown) => {
            const query = cond ? dialect.sqlToQuery(cond as SQL) : { params: [], sql: '' };
            return leaf(script.onUpdate(set, query.params, query.sql));
          },
        }),
      };
    },
    delete: () => {
      script.calls.push('delete');
      return {
        where: (cond: unknown) => {
          script.onDelete(paramsOf(cond));
          return leaf<Row>([]);
        },
      };
    },
    insert: () => {
      script.calls.push('insert');
      return {
        // One row or a batch (the run.outcome writer inserts a batch): awaitable, and `.onConflictDoNothing().returning()` answers every row as won.
        values: (v: Row | Row[]) => {
          const list = Array.isArray(v) ? v : [v];
          for (const row of list) script.onInsert(row);
          return Object.assign(Promise.resolve(), {
            onConflictDoNothing: () => ({ returning: () => Promise.resolve(list.map((row) => ({ executionId: row.executionId }))) }),
          });
        },
      };
    },
  };
}
