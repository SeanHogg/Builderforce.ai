/**
 * WHEN the VSIX journal compacts (the HOW is `localFirstCompaction.ts`).
 *
 * Fold the tail into a new base: stream the temp WITHOUT the cross-window lock, then catch up and
 * rename UNDER it. Queued on the store's serial queue behind the commit that tripped it, never
 * inside it, so this window's own commits wait for it; only other windows interleave. One job at
 * a time: a burst of commits queues one, and a failing compaction (a rename or lock that keeps
 * refusing) backs off rather than re-streaming the store per commit.
 *
 * Two triggers besides the shared tail policy (`shouldCompactJournal`):
 *   - a DRAINED queue: a sync that acknowledged tens of thousands of events leaves their rows in
 *     the base, parsed on every open, while its own frames stay under the tail thresholds — so
 *     `compactAfterAcknowledged` acknowledgements fold a new base whatever the tail measures;
 *   - `compactNow`: the open that migrated the event backlog folds the slim state at once.
 */

import type { DroppedRow, JournalCompactionPolicy, LocalFirstDelta, LocalFirstSnapshot, RetentionRule } from "@builderforce/local-first";
import { applyJournalRetention, pruneSettledReceipts, shouldCompactJournal } from "@builderforce/local-first";
import { compactJournal, type CompactionPorts } from "./localFirstCompaction";
import type { CompactionBackoff } from "./localFirstCompactionBackoff";
import type { PartitionCompactor } from "./localFirstPartitionCompaction";

/** Events this window acknowledged since its last compaction that fold a new base. */
export const COMPACT_AFTER_ACKNOWLEDGED = 20_000;

/** A policy every tail satisfies, the empty one too (`frames >= 0`): folds whatever the tail measures. */
export const FORCE_COMPACTION: Partial<JournalCompactionPolicy> = Object.freeze({ maxFrames: 0 });

export interface CompactionSchedulerPorts {
  readonly io: CompactionPorts["io"];
  view(): LocalFirstSnapshot;
  exclusive: CompactionPorts["exclusive"];
  /** The store's serial queue. */
  serialized(work: () => Promise<void>): Promise<void>;
  readonly backoff: CompactionBackoff;
  readonly policy?: Partial<JournalCompactionPolicy>;
  readonly compactAfterAcknowledged?: number;
  onBackgroundError(error: unknown): void;
  /** After a published compaction: drop these receipts (by event id) from the window's own state. */
  dropReceipts?(eventIds: readonly string[]): void;
  /** What the new base forgets (`applyJournalRetention`); the table is data (`localFirstRetentionRules.ts`). */
  readonly retention?: readonly RetentionRule[];
  readonly now?: () => Date;
  /** After a published compaction: drop these rows from the window's own state (in memory, never journaled). */
  dropRecords?(rows: readonly DroppedRow[]): void | Promise<void>;
  /** A partitioned store: each partition compacts on its own tail policy (`localFirstPartitionCompaction.ts`). */
  readonly partitions?: PartitionCompactor;
  /** Passed to `compactJournal`: true while partitioned rows still sit in main (the fold would drop them). */
  blocked?(): boolean;
  onBlocked?(): void;
}

export interface CompactionScheduler {
  /** Every commit this window appends (the drained-queue count). */
  noteCommit(delta: LocalFirstDelta): void;
  /** After a commit: queue a compaction when a trigger holds. */
  schedule(): void;
  /** Queue one now, whatever the tail measures. */
  compactNow(): void;
  /** After the open: queue one when the retention table has rows to forget (frees resident state, not just the file). */
  compactIfRetained(): void;
}

export function createCompactionScheduler(ports: CompactionSchedulerPorts): CompactionScheduler {
  let pending = false;
  let acknowledged = 0;
  /** Partitions this window's commits moved since the last `schedule` (`PartitionCompactor.due(among)`). */
  let moved = new Set<string>();
  let judgedAll = false;
  const threshold = ports.compactAfterAcknowledged ?? COMPACT_AFTER_ACKNOWLEDGED;
  const now = ports.now ?? ((): Date => new Date());

  const queue = (policy: Partial<JournalCompactionPolicy> | undefined): void => {
    pending = true;
    void ports.serialized(async () => {
      try {
        if (!ports.backoff.allowed()) return; // re-checked before the temp is streamed
        const counted = acknowledged;
        // The new base drops the receipts no status read needs (`pruneSettledReceipts`) — and once
        // it is published, this window drops them from its own state too, so it matches the file.
        let pruned: string[] = [];
        let forgotten: readonly DroppedRow[] = [];
        const view = (): LocalFirstSnapshot => {
          const full = ports.view();
          // Retention first (rows the base forgets, `localFirstRetentionRules.ts`), then the settled receipts.
          const retained = applyJournalRetention(full, ports.retention ?? [], now());
          forgotten = retained.dropped;
          const slim = pruneSettledReceipts(retained.snapshot);
          const kept = new Set(slim.receipts.map((receipt) => receipt.eventId));
          pruned = full.receipts.filter((receipt) => !kept.has(receipt.eventId)).map((receipt) => receipt.eventId);
          return slim;
        };
        const published = await compactJournal({
          io: ports.io, view, exclusive: ports.exclusive, policy,
          ...(ports.blocked ? { blocked: ports.blocked } : {}),
          ...(ports.onBlocked ? { onBlocked: ports.onBlocked } : {}),
        });
        if (published && pruned.length > 0) ports.dropReceipts?.(pruned);
        // Judged BEFORE the lock: the host deletes a row from memory only if it is still the version judged (a row another
        // window updated meanwhile reached the new base through the tail copy and must survive).
        if (published && forgotten.length > 0) await ports.dropRecords?.(forgotten);
        // A partitioned store folds each partition whose own tail is past ITS policy, on this same queue.
        for (const id of ports.partitions?.due() ?? []) await ports.partitions!.compact(id);
        acknowledged = Math.max(0, acknowledged - counted);
        ports.backoff.succeeded();
      } catch (error) {
        // Recheck the failed job's partitions after backoff, even when the next commit touches none of them.
        judgedAll = false;
        ports.backoff.failed();
        throw error;
      } finally {
        pending = false;
      }
    }).catch(ports.onBackgroundError);
  };

  return {
    noteCommit(delta) {
      acknowledged += delta.acknowledgedEvents?.length ?? 0;
      for (const id of Object.keys(delta.partitionPointers ?? {})) moved.add(id);
    },
    schedule() {
      const drained = acknowledged >= threshold;
      // Only the partitions this window's commits moved since the last check are judged (a commit costs its own partitions,
      // not every partition of the store); the queued job itself judges them all (`due()` in `queue`).
      // The FIRST check judges every partition once (what the open adopted may already be past the policy).
      const partitionsDue = ports.partitions?.due(judgedAll ? moved : undefined) ?? [];
      judgedAll = true;
      moved = new Set(partitionsDue); // a due partition that cannot be queued yet is judged again next time
      const due = drained || shouldCompactJournal(ports.io.tail(), ports.policy) || partitionsDue.length > 0;
      if (pending || !due || !ports.backoff.allowed()) return;
      moved.clear();
      // A drained queue folds whatever the tail measures: one frame is enough.
      queue(drained ? { maxFrames: 1 } : ports.policy);
    },
    compactNow() {
      queue({ maxFrames: 1 });
    },
    compactIfRetained() {
      if (pending || !ports.backoff.allowed() || !ports.retention?.length) return;
      // The first compaction after the open also cuts the RESIDENT state: fold now when retention has rows to forget.
      const { dropped } = applyJournalRetention(ports.view(), ports.retention, now());
      // FORCED: right after an open the tail is often EMPTY (a journal that is one base frame), and `maxFrames: 1` never
      // trips on 0 frames — retention would then never fold. Zero frames is "any tail", the empty one included.
      if (dropped.length > 0) queue(FORCE_COMPACTION);
    },
  };
}
