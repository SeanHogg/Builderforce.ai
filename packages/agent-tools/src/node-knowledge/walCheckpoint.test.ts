/**
 * Release run 50183571650 (`/scan`, CPU profile): one `exec` under `applyTaken` held the extension host for 264 ms. That was
 * SQLite's WAL auto-checkpoint running inside the COMMIT. The host's connection now never auto-checkpoints
 * (`wal_autocheckpoint = 0`). An apply that leaves the log above the threshold schedules ONE PASSIVE checkpoint through the
 * host's runner (the editor's worker). A failed worker is retried at the next threshold of growth, and the host takes over at
 * idle only after several failures in a row. With no runner (on-prem) the host checkpoints at idle, so the log cannot grow
 * without bound. Real SQLite files for the open and the apply; seams for the scheduler's timing.
 */

import { mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { bigChange } from './knowledgeRows.test-util.js';
import { localSqliteAvailable, openLocalSqlite, type LocalSqliteDb } from '../node-local-sqlite.js';
import { knowledgeDbPath, openKnowledgeDb, type OpenKnowledgeDb } from './openKnowledgeDb.js';
import { checkpointKnowledgeFile } from './vacuumFile.js';
import { WAL_CHECKPOINT_THRESHOLD_BYTES, WalCheckpointScheduler, walFileBytes, WORKER_FAILURES_BEFORE_HOST, type WalCheckpointOutcome } from './walCheckpoint.js';

const dirs: string[] = [];
const open: OpenKnowledgeDb[] = [];
afterEach(() => {
    for (const o of open.splice(0)) { try { o.persistence.close(); } catch { /* closed by the test */ } }
    for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

function folder(): string {
    const dir = mkdtempSync(join(tmpdir(), 'knowledge-wal-'));
    dirs.push(dir);
    return dir;
}

function opened(dir: string): OpenKnowledgeDb {
    const o = openKnowledgeDb(dir);
    open.push(o);
    return o;
}

const pragma = (db: LocalSqliteDb, name: string): number => Number(Object.values(db.prepare(`PRAGMA ${name}`).get() as Record<string, unknown>)[0]);

/** `facts` facts of about 3 KiB each: 2,000 of them leave well over 4 MiB in the log. */
const largeChange = (facts: number) => bigChange(facts, { padding: 3000, bodies: false });

/** A promise the test settles. */
function deferred<T>(): { promise: Promise<T>; resolve: (v: T) => void } {
    let resolve!: (v: T) => void;
    const promise = new Promise<T>((r) => { resolve = r; });
    return { promise, resolve };
}

describe.skipIf(!localSqliteAvailable())('the knowledge file\'s WAL checkpoint', () => {
    it('regression: the host connection never auto-checkpoints (wal_autocheckpoint is 0 on a WAL file)', () => {
        const o = opened(folder());
        expect(o.journalMode).toBe('wal');
        expect(pragma(o.persistence.db, 'wal_autocheckpoint')).toBe(0);
        expect(pragma(o.persistence.db, 'journal_size_limit')).toBe(WAL_CHECKPOINT_THRESHOLD_BYTES);
        expect(o.walCheckpoint).toBeDefined();
        expect(o.persistence.walCheckpoint).toBe(o.walCheckpoint);
    });

    it('regression: a file of a newer format keeps its open unchanged (no checkpoint pragma, no scheduler)', () => {
        const dir = folder();
        const first = openKnowledgeDb(dir);
        first.persistence.db.prepare("INSERT INTO meta(k, v) VALUES ('format', '99') ON CONFLICT(k) DO UPDATE SET v = excluded.v").run();
        first.persistence.close();
        const newer = opened(dir);
        expect(newer.persistence.formatNewer).toBe(true);
        expect(newer.journalMode).toBe('unchanged');
        expect(pragma(newer.persistence.db, 'wal_autocheckpoint')).toBe(1000); // SQLite's default: nothing was set
        expect(pragma(newer.persistence.db, 'journal_size_limit')).toBe(-1);
        expect(newer.walCheckpoint).toBeUndefined();
        expect(newer.persistence.walCheckpoint).toBeUndefined();
    });

    it('a DELETE-mode file opened with manualWalCheckpoint keeps the default auto-checkpoint (the option is WAL-only)', () => {
        const path = join(folder(), 'x.sqlite');
        const created = openLocalSqlite(path, { busyTimeoutMs: 100 });
        created.db.exec('PRAGMA journal_mode = DELETE');
        created.db.close();
        const { db } = openLocalSqlite(path, { busyTimeoutMs: 100, manualWalCheckpoint: { journalSizeLimitBytes: 1024 } });
        try {
            expect(pragma(db, 'wal_autocheckpoint')).toBe(1000);
            expect(pragma(db, 'journal_size_limit')).toBe(-1);
        } finally { db.close(); }
    });

    it('regression: an apply that leaves the WAL above the threshold schedules one off-thread PASSIVE checkpoint', async () => {
        const dir = folder();
        const o = opened(dir);
        const onHost = vi.spyOn(o.persistence, 'checkpointOnGate');
        const reply = deferred<WalCheckpointOutcome>();
        const runner = vi.fn(() => reply.promise);
        o.walCheckpoint!.runner = runner;
        await o.persistence.apply(largeChange(2000));
        expect(walFileBytes(knowledgeDbPath(dir))).toBeGreaterThan(WAL_CHECKPOINT_THRESHOLD_BYTES); // the COMMIT copied nothing
        expect(runner).toHaveBeenCalledTimes(1);
        expect(runner).toHaveBeenCalledWith(dir);
        await o.persistence.apply(largeChange(1)); // a commit while that checkpoint runs schedules no second one
        expect(runner).toHaveBeenCalledTimes(1);
        reply.resolve({ ran: true });
        await reply.promise;
        await new Promise<void>((resolve) => setImmediate(resolve));
        expect(onHost).not.toHaveBeenCalled(); // the worker ran it: the host's connection did not
    });

    it('checkpointKnowledgeFile copies the log into the file on a connection of its own', async () => {
        const dir = folder();
        const o = opened(dir);
        o.walCheckpoint!.runner = async () => ({ ran: true }); // nothing scheduled may touch the file during the test
        await o.persistence.apply(largeChange(2000));
        const before = statSync(knowledgeDbPath(dir)).size;
        checkpointKnowledgeFile(dir);
        expect(statSync(knowledgeDbPath(dir)).size).toBeGreaterThan(before);
    });

    it('checkpointKnowledgeFile refuses a file of a newer format', () => {
        const dir = folder();
        const first = openKnowledgeDb(dir);
        first.persistence.db.prepare("INSERT INTO meta(k, v) VALUES ('format', '99') ON CONFLICT(k) DO UPDATE SET v = excluded.v").run();
        first.persistence.close();
        expect(() => checkpointKnowledgeFile(dir)).toThrow(/knowledge_index_format_newer/);
    });
});

describe('WalCheckpointScheduler', () => {
    const now = (run: () => void): void => run();
    const make = (bytes: () => number, onHost = vi.fn(async () => undefined)) => {
        const s = new WalCheckpointScheduler({ folderDir: '/w', dbPath: '/w/x.sqlite', onHost, thresholdBytes: 100, walBytes: bytes, idle: now });
        const onError = vi.fn();
        s.onError = onError;
        return { s, onHost, onError };
    };
    const settle = () => new Promise<void>((resolve) => setImmediate(resolve));

    it('a log at or under the threshold schedules nothing', async () => {
        const { s, onHost } = make(() => 100);
        const runner = vi.fn(async (): Promise<WalCheckpointOutcome> => ({ ran: true }));
        s.runner = runner;
        s.afterCommit();
        await settle();
        expect(runner).not.toHaveBeenCalled();
        expect(onHost).not.toHaveBeenCalled();
    });

    it('a log that could not restart is checkpointed again only after it grows by another threshold', async () => {
        let bytes = 150;
        const { s } = make(() => bytes);
        const runner = vi.fn(async (): Promise<WalCheckpointOutcome> => ({ ran: true }));
        s.runner = runner;
        s.afterCommit();
        await settle();
        s.afterCommit(); // the same size: a reader held the old log
        await settle();
        expect(runner).toHaveBeenCalledTimes(1);
        bytes = 260;
        s.afterCommit();
        await settle();
        expect(runner).toHaveBeenCalledTimes(2);
    });

    it('regression: with no runner the checkpoint runs on the host connection at idle (the log never grows without bound)', async () => {
        const { s, onHost, onError } = make(() => 500);
        s.afterCommit();
        await settle();
        expect(onHost).toHaveBeenCalledTimes(1);
        expect(onError).not.toHaveBeenCalled();
    });

    it('regression: a failed or missing worker is reported and retried at the next threshold of growth, never run on the host at once', async () => {
        let bytes = 150;
        const { s, onHost, onError } = make(() => bytes);
        const runner = vi.fn()
            .mockResolvedValueOnce({ ran: false, reason: 'failed', error: 'busy' })
            .mockResolvedValueOnce({ ran: false, reason: 'no-worker' })
            .mockResolvedValue({ ran: true });
        s.runner = runner;
        s.afterCommit();
        await settle();
        expect(onError).toHaveBeenCalledWith(expect.objectContaining({ message: expect.stringContaining('busy') }));
        s.afterCommit(); // no growth since the failed run: no retry yet
        await settle();
        expect(runner).toHaveBeenCalledTimes(1);
        bytes = 260;
        s.afterCommit();
        await settle();
        expect(runner).toHaveBeenCalledTimes(2);
        expect(onError).toHaveBeenLastCalledWith(expect.objectContaining({ message: expect.stringContaining('worker bundle is missing') }));
        bytes = 370;
        s.afterCommit();
        await settle();
        expect(runner).toHaveBeenCalledTimes(3); // the worker ran: the failure count starts over
        expect(onHost).not.toHaveBeenCalled();
    });

    it(`regression: after ${WORKER_FAILURES_BEFORE_HOST} worker failures in a row the host checkpoints at idle, reported (the log stays bounded)`, async () => {
        let bytes = 150;
        const { s, onHost, onError } = make(() => bytes);
        s.runner = async () => ({ ran: false, reason: 'failed', error: 'busy' });
        for (let i = 0; i < WORKER_FAILURES_BEFORE_HOST; i++) {
            s.afterCommit();
            await settle();
            await settle();
            expect(onHost).toHaveBeenCalledTimes(i === WORKER_FAILURES_BEFORE_HOST - 1 ? 1 : 0);
            bytes += 110;
        }
        expect(onError).toHaveBeenCalledWith(expect.objectContaining({ message: expect.stringContaining('checkpointing on the host thread') }));
    });

    it('a failed host checkpoint and a failed size read are reported, never swallowed', async () => {
        const failure = new Error('SQLITE_IOERR');
        const { s, onError } = make(() => 500, vi.fn(async () => { throw failure; }));
        s.afterCommit();
        await settle();
        expect(onError).toHaveBeenCalledWith(failure);
        const statFailure = Object.assign(new Error('EACCES'), { code: 'EACCES' });
        const second = make(() => { throw statFailure; });
        second.s.afterCommit();
        expect(second.onError).toHaveBeenCalledWith(statFailure);
    });

    it('after dispose nothing is scheduled and a pending fallback leaves the closed connection alone', async () => {
        let idleRun: (() => void) | undefined;
        const onHost = vi.fn(async () => undefined);
        const s = new WalCheckpointScheduler({ folderDir: '/w', dbPath: '/w/x.sqlite', onHost, thresholdBytes: 100, walBytes: () => 500, idle: (run) => { idleRun = run; } });
        s.afterCommit();
        await settle();
        s.dispose();
        idleRun?.();
        await settle();
        expect(onHost).not.toHaveBeenCalled();
    });

    it('regression: flush skips the worker when the log is under one page', async () => {
        const { s, onHost } = make(() => 4095);
        const runner = vi.fn(async (): Promise<WalCheckpointOutcome> => ({ ran: true }));
        s.runner = runner;
        await s.flush();
        expect(runner).not.toHaveBeenCalled();
        expect(onHost).not.toHaveBeenCalled();
    });

    it('a flush whose worker fails reports it and leaves the rest to the close (no host checkpoint)', async () => {
        const { s, onHost, onError } = make(() => 5000);
        s.runner = async () => ({ ran: false, reason: 'failed', error: 'busy' });
        await s.flush();
        expect(onError).toHaveBeenCalledTimes(1);
        expect(onHost).not.toHaveBeenCalled();
    });

    it('flush waits for the checkpoint in flight, then runs one more', async () => {
        const reply = deferred<WalCheckpointOutcome>();
        const { s } = make(() => 5000);
        const runner = vi.fn().mockReturnValueOnce(reply.promise).mockResolvedValue({ ran: true });
        s.runner = runner;
        s.afterCommit();
        const flushed = s.flush();
        expect(runner).toHaveBeenCalledTimes(1);
        reply.resolve({ ran: true });
        await flushed;
        expect(runner).toHaveBeenCalledTimes(2);
    });

    it('walFileBytes answers 0 when there is no log', () => {
        expect(walFileBytes(join(tmpdir(), `no-such-${Date.now()}.sqlite`))).toBe(0);
    });
});
