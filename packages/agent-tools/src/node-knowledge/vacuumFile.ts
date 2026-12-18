/**
 * node-knowledge/vacuumFile.ts — `VACUUM` of a folder's knowledge SQLite file, on its OWN connection (AE-G077 Phase 2).
 *
 * A sweep of the `extracted` table frees pages inside the file; only `VACUUM` gives them back to the disk. On a multi-GB file it is
 * a long synchronous statement that also needs room for a full copy, so a host runs {@link vacuumKnowledgeFile} in a worker thread
 * (never on its own thread) and asks {@link vacuumSpace} first. This module opens a separate connection (the host's stays untouched;
 * the statement waits at most the busy timeout for its lock) and refuses a file of a newer format, which is read, never written.
 * {@link checkpointKnowledgeFile}, the host's off-thread WAL checkpoint, runs the same way on a connection of its own.
 */

import { existsSync, statSync, statfsSync } from 'node:fs';
import { dirname } from 'node:path';
import { openLocalSqlite, type LocalSqliteDb } from '../node-local-sqlite.js';
import { KNOWLEDGE_BUSY_TIMEOUT_MS, knowledgeDbPath } from './openKnowledgeDb.js';
import { FORMAT_VERSION, readFormat } from './sqliteRows.js';

/** `VACUUM` rebuilds the file as a copy: it needs about this many times the file's size free (the copy, and the journal beside it). */
export const VACUUM_FREE_SPACE_FACTOR = 2;

export interface VacuumSpace {
    ok: boolean;
    /** The file and its write-ahead log, in bytes (0 when there is no file). */
    fileBytes: number;
    /** Bytes free for this user on the file's volume. */
    freeBytes: number;
    neededBytes: number;
}

const sizeOf = (path: string): number => { try { return statSync(path).size; } catch { return 0; } };

/** Free bytes on the volume holding `path`. */
export const freeBytesAt = (path: string): number => { const s = statfsSync(path); return Number(s.bavail) * Number(s.bsize); };

/** Whether the volume has room for a `VACUUM` of the folder's file. `freeBytes` is a seam for tests; the default reads the volume. */
export function vacuumSpace(folderDir: string, freeBytes: (path: string) => number = freeBytesAt): VacuumSpace {
    const path = knowledgeDbPath(folderDir);
    const fileBytes = sizeOf(path) + sizeOf(`${path}-wal`);
    const neededBytes = fileBytes * VACUUM_FREE_SPACE_FACTOR;
    const free = freeBytes(dirname(path));
    return { ok: free >= neededBytes, fileBytes, freeBytes: free, neededBytes };
}

/** Runs `work` on a connection of its own to the folder's file (none when there is no file), refusing a newer format, then closes it. */
function onOwnConnection(folderDir: string, busyTimeoutMs: number, work: (db: LocalSqliteDb) => void): void {
    const path = knowledgeDbPath(folderDir);
    if (!existsSync(path)) return;
    // No journal-mode statement (`wal` unset): the file's own mode stands.
    const { db } = openLocalSqlite(path, { busyTimeoutMs });
    try {
        if (readFormat(db) > Number(FORMAT_VERSION)) throw new Error('knowledge_index_format_newer: this file was written by a newer BuilderForce; it is read-only here');
        work(db);
    } finally {
        db.close();
    }
}

/** Runs `VACUUM` over the folder's knowledge file through a connection of its own, then closes it. Throws on a newer format, a busy file or a failed statement. */
export function vacuumKnowledgeFile(folderDir: string, busyTimeoutMs: number = KNOWLEDGE_BUSY_TIMEOUT_MS): void {
    onOwnConnection(folderDir, busyTimeoutMs, (db) => db.exec('VACUUM'));
}

/**
 * Copies the folder's write-ahead log into the file with `PRAGMA wal_checkpoint(PASSIVE)`, through a connection of its own (the
 * host's never checkpoints: `walCheckpoint.ts`). PASSIVE never waits on a reader or a writer: it copies what it can now and the rest
 * waits for the next one. A host runs it in a worker thread, as {@link vacuumKnowledgeFile}. Throws on a newer format or a failed statement.
 */
export function checkpointKnowledgeFile(folderDir: string, busyTimeoutMs: number = KNOWLEDGE_BUSY_TIMEOUT_MS): void {
    onOwnConnection(folderDir, busyTimeoutMs, (db) => { db.prepare('PRAGMA wal_checkpoint(PASSIVE)').get(); });
}
