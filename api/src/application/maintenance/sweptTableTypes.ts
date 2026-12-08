/**
 * The shape of one {@link SweptTable} registry entry — the contract every
 * `sweptTables*.ts` declaration module implements. The registry itself, and the
 * reasoning behind it, lives in `sweptTables.ts`.
 */
import type { Db } from '../../infrastructure/database/connection';
import type { PurgeStatement } from './boundedPurge';

/** Which Neon database a relation lives in — they are separate endpoints. */
export type SweptConnection = 'primary' | 'transactional';

export interface SweptTable {
  /** Physical relation name. This is the identifier `VACUUM` and `pg_class` use, so
   *  it must match the table's `pgTable(...)` name, not the Drizzle export. */
  relation: string;
  /** The endpoints this relation is swept on — purge, rollup, redact and vacuum all
   *  iterate it.
   *
   *  ONE per relation. Logs, audit, telemetry and the usage ledger are
   *  `OPERATIONAL`: their writers moved there (`llm_*`/`api_error_log` 2026-07-13,
   *  run telemetry 2026-10-03) and the core residue was copied and purged on 2026-10-25.
   *  They used to be listed on `primary` too, and that is what kept core holding
   *  telemetry: the rollup step INSERTS, so sweeping core's copy wrote fresh rows into
   *  it every night. Core's empty copies remain only so a single-database environment
   *  (local, tests) has the tables; there `transactional` resolves to core anyway. */
  connections: readonly SweptConnection[];
  /** Days of history kept before older rows are purged. */
  retentionDays: number;
  /**
   * The SHORTEST window this table may be purged to while the database is under
   * storage pressure — never below what a live consumer can still reach.
   *
   * WHY A SECOND NUMBER RATHER THAN JUST A SMALLER `retentionDays`. The steady-state
   * window is chosen for what someone might want; this one is chosen for what
   * something would BREAK without. They are different questions and only the second
   * is safe to apply automatically. `runStoragePressureSweep` compresses each table
   * from `retentionDays` toward this floor as the endpoint fills, so a sweep run at
   * 95% can never delete a compliance window, an unbilled meter period or a run
   * diagnostic that a live surface still reads — the floor is the statement of what
   * that is, per table, beside the window it defends.
   *
   * Omitted = the table is NOT compressible and is purged on `retentionDays` at every
   * pressure tier. That is the right declaration for a relation whose window is set by
   * an external obligation rather than by taste.
   */
  pressureFloorDays?: number;
  /**
   * May the weekly bloat reclaim REWRITE this relation? Default true.
   *
   * WHY THE TWO OPERATIONS COME APART HERE. The registry's opening claim is that
   * membership is the permission, and that it is safe because every member is a
   * diagnostic log whose writer is explicitly allowed to fail — so an ACCESS EXCLUSIVE
   * rewrite that briefly blocks it costs a log line. `activity_log` breaks exactly half
   * of that: its writer IS best-effort (`recordActivity` swallows its own errors), but
   * what it would lose is an AUDIT line, and an audit trail with a hole in it is worse
   * than a large one. It still needs the other half — plain `VACUUM (ANALYZE)` takes no
   * exclusive lock, and without it a table that is being deleted from keeps its
   * high-water mark forever, which is the precise failure this registry was written to
   * stop.
   *
   * So: `false` means retention and plain vacuum, never a rewrite. A relation marked
   * this way can still be rewritten deliberately from the superadmin maintenance route,
   * where a person chose the moment.
   */
  reclaimable?: boolean;
  /** Why this window and not another — the reasoning that used to live inline. */
  rationale: string;
  /** The DELETE of rows older than `cutoff`, returned UNEXECUTED and bounded
   *  (`boundedDelete`) so the retention pass can batch one endpoint's purges into
   *  a single round trip. Takes the db for its own connection. */
  purge: (db: Db, cutoff: Date) => PurgeStatement;
  /**
   * Optional COLUMN-level retention, on a shorter window than the row's.
   *
   * WHY A SECOND WINDOW. On some of these relations the fat part of a row and the useful
   * part have very different lifespans. `tool_audit_events` is the case that motivated
   * this: it is retained 90 days because the SOC 2 evidence export reads up to 90 days —
   * but that export, and the compliance summary beside it, select only `ts`, `toolName`,
   * `category`, `agentHostId`, `cloudAgentRef`, `executionId` and `durationMs`. The
   * `args` and `result` payloads they never touch were 186 MB of a 298 MB table: 62% of
   * it, and 20% of the whole database, kept solely because the narrow columns beside them
   * had to be.
   *
   * Blanking the payload past a shorter window keeps the compliance record complete for
   * its full 90 days at a third of the size. It is deliberately a SEPARATE knob from
   * `retentionDays` rather than a shorter retention: dropping the ROW would break the
   * evidence pack, and that is exactly the trade this exists to avoid making.
   */
  redact?: {
    /** Days before the payload columns are blanked — must be < `retentionDays`. */
    afterDays: number;
    /**
     * The shortest window the payload may be kept under storage pressure — same contract
     * as the row-level {@link SweptTable.pressureFloorDays}, applied to the COLUMN.
     *
     * WHY REDACTION HAS TO COMPRESS TOO. Compressing only the row window cannot help a
     * table whose weight is its payload and whose rows are all young. That is exactly
     * how `llm_traces` stood on 2026-09-16: 209 of its 241 MB was body text in TOAST,
     * written almost entirely in the previous five days, so a 7-day redaction had nothing
     * to blank and a purge floored at 7 days had nothing to delete — the sweep would have
     * reported "critical" and freed nothing. A payload window is the cheaper one to give
     * up: the row, and every figure computed from it, survives.
     */
    pressureFloorDays?: number;
    /** What the payload is and why nothing needs it past the window. */
    rationale: string;
    /** Blank the payload on rows older than `cutoff`, leaving the row itself intact. */
    run: (db: Db, cutoff: Date) => Promise<unknown>;
  };
  /**
   * Optional GRAIN-level retention — the third and last stage.
   *
   * WHY A THIRD KNOB. `redact` shrinks a row and `purge` deletes it, and on
   * `tool_audit_events` neither could touch the actual cost. Redaction already took it
   * from 298 MB to 176 MB and then stopped, because what remained was 665,010 NARROW
   * rows: the cost was the row COUNT, and the count could not come down while the 90-day
   * evidence window required the rows to exist.
   *
   * A rollup resolves that by changing what "the row" means. Every figure the consumers
   * compute is a sum over a handful of dimensions, so a day of calls folded to one row
   * per (dimension set) preserves all of them — measured 170:1 — and the fold is itself
   * an audit artifact: this agent called this tool this many times on this day. What is
   * lost is the ability to cite ONE call.
   *
   * ORDERING IS THE SAFETY PROPERTY: `redact.afterDays` < `rollup.afterDays` <
   * `retentionDays`. A row is folded only after its payload has already been blanked, so
   * the fold discards a row with nothing left in it but the dimensions the tally keeps.
   * `retentionPurge.test.ts` enforces the chain.
   */
  rollup?: {
    /** Days before rows are folded to a coarser grain — must be > `redact.afterDays`
     *  and < `retentionDays`. */
    afterDays: number;
    /** What grain the fold lands on and which figures survive it unchanged. */
    rationale: string;
    /** Fold rows older than `cutoff` into their summary relation and remove them. */
    run: (db: Db, cutoff: Date) => Promise<unknown>;
  };
}

/** Insights daily rollups keep 13 months (PRD 33 D3). */
export const ROLLUP_DAYS = 400;
