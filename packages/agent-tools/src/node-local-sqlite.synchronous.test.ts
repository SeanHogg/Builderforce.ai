/**
 * DEFER-G023: the knowledge file is opened with `synchronous = NORMAL` while it is in WAL (no fsync per COMMIT: still atomic and
 * uncorruptible; a power loss may drop the last commits of a re-derivable cache). A DELETE-mode file (a network share) and a
 * read-only open keep the default FULL (2). Real files, as the other opener tests.
 */

import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { localSqliteAvailable, openLocalSqlite, type LocalSqliteDb } from './node-local-sqlite.js';
import { openKnowledgeDb } from './node-knowledge/openKnowledgeDb.js';

const dirs: string[] = [];
afterEach(() => { for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); });

function tempDir(): string {
    const dir = mkdtempSync(join(tmpdir(), 'local-sqlite-sync-'));
    dirs.push(dir);
    return dir;
}
const dbPath = (): string => join(tempDir(), 'x.sqlite');

const synchronous = (db: LocalSqliteDb): number => Number((db.prepare('PRAGMA synchronous').get() as { synchronous: number }).synchronous);
const FULL = 2;
const NORMAL = 1;

describe.skipIf(!localSqliteAvailable())('openLocalSqlite: synchronous = NORMAL only in WAL', () => {
    it('regression: a WAL open with synchronousNormalInWal runs synchronous = NORMAL (1)', () => {
        const { db, journalMode } = openLocalSqlite(dbPath(), { busyTimeoutMs: 100, check: true, wal: true, synchronousNormalInWal: true });
        try {
            expect(journalMode).toBe('wal');
            expect(synchronous(db)).toBe(NORMAL);
        } finally { db.close(); }
    });

    it('regression: without the option a WAL open keeps the default FULL (2)', () => {
        const { db, journalMode } = openLocalSqlite(dbPath(), { busyTimeoutMs: 100, wal: true });
        try {
            expect(journalMode).toBe('wal');
            expect(synchronous(db)).toBe(FULL);
        } finally { db.close(); }
    });

    it('regression: a DELETE-mode file keeps FULL (2) even with the option (NORMAL is not corruption-safe there)', () => {
        const path = dbPath();
        const created = openLocalSqlite(path, { busyTimeoutMs: 100 });
        try {
            created.db.exec('CREATE TABLE t(x)');
            expect(created.db.prepare('PRAGMA journal_mode').get()).toEqual({ journal_mode: 'delete' });
        } finally { created.db.close(); }
        const { db, journalMode } = openLocalSqlite(path, { busyTimeoutMs: 100, synchronousNormalInWal: true });
        try {
            expect(journalMode).toBe('unchanged');
            expect(db.prepare('PRAGMA journal_mode').get()).toEqual({ journal_mode: 'delete' }); // reading the mode changed nothing
            expect(synchronous(db)).toBe(FULL);
        } finally { db.close(); }
    });

    it('regression: a file already in WAL, opened without asking for WAL, still gets NORMAL (the mode IN EFFECT decides)', () => {
        const path = dbPath();
        openLocalSqlite(path, { busyTimeoutMs: 100, wal: true }).db.close();
        const { db, journalMode } = openLocalSqlite(path, { busyTimeoutMs: 100, synchronousNormalInWal: true });
        try {
            expect(journalMode).toBe('unchanged');
            expect(synchronous(db)).toBe(NORMAL);
        } finally { db.close(); }
    });

    it('regression: when WAL is refused (an in-memory file) the open keeps FULL (2)', () => {
        const { db, journalMode } = openLocalSqlite(':memory:', { busyTimeoutMs: 100, wal: true, synchronousNormalInWal: true });
        try {
            expect(journalMode).not.toBe('wal');
            expect(synchronous(db)).toBe(FULL);
        } finally { db.close(); }
    });

    it('regression: a read-only open is left alone (FULL, 2)', () => {
        const path = dbPath();
        openLocalSqlite(path, { busyTimeoutMs: 100, wal: true }).db.close();
        const { db, journalMode } = openLocalSqlite(path, { readOnly: true, busyTimeoutMs: 100, wal: true, synchronousNormalInWal: true });
        try {
            expect(journalMode).toBe('readonly');
            expect(synchronous(db)).toBe(FULL);
        } finally { db.close(); }
    });

    it('regression: the knowledge store opens its file in WAL with synchronous = NORMAL', () => {
        const opened = openKnowledgeDb(tempDir());
        try {
            expect(opened.journalMode).toBe('wal');
            expect(synchronous(opened.persistence.db)).toBe(NORMAL);
        } finally { opened.persistence.close(); }
    });
});
