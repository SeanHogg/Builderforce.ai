/**
 * node-knowledge/walCheckpoint.ts — when, and where, the knowledge file's write-ahead log is checkpointed.
 *
 * The host's connection never checkpoints on its own (`openLocalSqlite` `manualWalCheckpoint`: `wal_autocheckpoint = 0`). If
 * it did, SQLite would run the checkpoint inside the COMMIT that crossed 1000 pages, copying the log into the file and fsyncing
 * it on the host's thread (a 264 ms block on a /scan, Release run 50183571650). Instead, after each of its commits the store
 * asks {@link WalCheckpointScheduler.afterCommit}. When the log has grown past {@link WAL_CHECKPOINT_THRESHOLD_BYTES}, ONE
 * `PRAGMA wal_checkpoint(PASSIVE)` is scheduled. PASSIVE never waits on a reader or a writer.
 *
 * How the log is measured: the `-wal` file's size, one `stat` and no SQLite lock. A checkpoint's own result also counts the log's
 * pages, but reading it means running the checkpoint. The size is the live log because the host connection also sets
 * `journal_size_limit` to the threshold: after a checkpoint the next writer restarts the log, and its first commit truncates the
 * file back to the cap. A log that cannot restart, because a reader still holds an old snapshot, stays large; the store
 * schedules again only once it has grown by another threshold since the last run, never on every commit.
 *
 * Where it runs:
 *   - with a runner (the editor: its knowledge-file worker, the one `VACUUM` uses, on its own connection). A worker that fails
 *     or is missing is reported and retried at the next threshold of growth; it does NOT fall back to the host at once, because
 *     a host checkpoint copies 4 MB or more and fsyncs the file on the host's thread, the very stall this avoids. Only after
 *     {@link WORKER_FAILURES_BEFORE_HOST} failures in a row does the host run it at idle (reported), so the log stays bounded;
 *   - without a runner (the on-prem runtime, which has no worker): on the host's own connection at its next idle turn.
 * A host checkpoint runs on the store's gate, never inside an open transaction. Every failure goes to `onError`, never swallowed.
 */

import { statSync } from 'node:fs';

/** SQLite's own auto-checkpoint size: 1000 pages of 4 KiB. */
export const WAL_CHECKPOINT_THRESHOLD_BYTES = 1000 * 4096;

/** A log under one page holds nothing to copy. */
const WAL_PAGE_BYTES = 4096;

/** Worker failures in a row (each at a fresh threshold of growth) before the host checkpoints at idle, so the log stays bounded. */
export const WORKER_FAILURES_BEFORE_HOST = 3;

export type WalCheckpointOutcome =
    | { ran: true }
    | { ran: false; reason: 'no-worker' }
    | { ran: false; reason: 'failed'; error: string };

/** Runs the folder's PASSIVE checkpoint off the host's thread (the editor: its knowledge-file worker). Never rejects. */
export type WalCheckpointRunner = (folderDir: string) => Promise<WalCheckpointOutcome>;

/** The size of the file's write-ahead log in bytes; 0 when there is none. Any other stat failure is thrown. */
export function walFileBytes(dbPath: string): number {
    try {
        return statSync(`${dbPath}-wal`).size;
    } catch (err) {
        if ((err as NodeJS.ErrnoException | null)?.code === 'ENOENT') return 0;
        throw err;
    }
}

export interface WalCheckpointSchedulerOptions {
    folderDir: string;
    dbPath: string;
    /** The host's checkpoint: PASSIVE on its own connection, on the store's gate. */
    onHost: () => Promise<void>;
    thresholdBytes?: number;
    /** Seams, for tests. */
    walBytes?: (dbPath: string) => number;
    idle?: (run: () => void) => void;
}

/** What the store calls; an interface so `sqliteRows.ts` needs no import of this module. */
export interface WalCheckpointHook {
    afterCommit(): void;
    dispose(): void;
}

export class WalCheckpointScheduler implements WalCheckpointHook {
    /** The off-thread runner (the editor's worker). Unset: every checkpoint runs on the host at idle (the on-prem runtime). */
    runner: WalCheckpointRunner | undefined;
    /** Hears of a failed checkpoint and a failed size read. Default: the host console. */
    onError: ((err: unknown) => void) | undefined;

    private inFlight: Promise<void> | undefined;
    /** The log's size when the last checkpoint was scheduled: a log that could not restart is not scheduled again until it grows. */
    private checkpointedAt = 0;
    private workerFailures = 0;
    private disposed = false;
    private readonly threshold: number;

    constructor(private readonly opts: WalCheckpointSchedulerOptions) {
        this.threshold = opts.thresholdBytes ?? WAL_CHECKPOINT_THRESHOLD_BYTES;
    }

    /** After a commit of the host's connection: schedules ONE checkpoint when the log is over the threshold (and none runs). */
    afterCommit(): void {
        if (this.disposed || this.inFlight) return;
        const bytes = this.walBytes();
        if (bytes === undefined) return;
        if (bytes < this.checkpointedAt) this.checkpointedAt = 0; // the log restarted and was truncated
        if (bytes <= this.threshold || bytes - this.checkpointedAt < this.threshold) return;
        this.checkpointedAt = bytes;
        this.inFlight = this.run(false).finally(() => { this.inFlight = undefined; });
    }

    /**
     * Before the connection closes: waits for a checkpoint in flight, then runs one more in the worker, so the close (which
     * checkpoints whatever is left on the host's thread) has little to copy. A log under one page has nothing to copy: no worker.
     */
    async flush(): Promise<void> {
        if (this.disposed) return;
        await this.inFlight;
        const bytes = this.walBytes();
        if (bytes === undefined || bytes < WAL_PAGE_BYTES) return;
        await this.run(true);
    }

    /** The connection closed: nothing more is scheduled, and a pending host checkpoint does not touch it. */
    dispose(): void { this.disposed = true; }

    private walBytes(): number | undefined {
        try {
            return (this.opts.walBytes ?? walFileBytes)(this.opts.dbPath);
        } catch (err) {
            this.report(err);
            return undefined;
        }
    }

    /** `closing`: before a close, a failed worker is reported only (the close checkpoints the rest itself). */
    private async run(closing: boolean): Promise<void> {
        try {
            if (this.runner) {
                const outcome = await this.runner(this.opts.folderDir);
                if (outcome.ran) { this.workerFailures = 0; return; }
                this.workerFailures++;
                const why = outcome.reason === 'failed' ? outcome.error : 'the worker bundle is missing';
                this.report(new Error(`knowledge WAL checkpoint did not run off the host thread (${this.workerFailures} in a row): ${why}`));
                if (closing || this.workerFailures < WORKER_FAILURES_BEFORE_HOST) return; // retried at the next threshold of growth
                this.workerFailures = 0;
                this.report(new Error(`knowledge WAL checkpoint: ${WORKER_FAILURES_BEFORE_HOST} worker failures in a row; checkpointing on the host thread at idle so the log stays bounded`));
            } else if (closing) {
                return; // no worker: the close checkpoints the log itself
            }
            await new Promise<void>((resolve) => (this.opts.idle ?? setImmediate)(resolve));
            if (this.disposed) return;
            await this.opts.onHost();
        } catch (err) {
            this.report(err);
        }
    }

    private report(err: unknown): void {
        (this.onError ?? ((e: unknown) => console.error('[knowledge] WAL checkpoint failed', e)))(err);
    }
}
