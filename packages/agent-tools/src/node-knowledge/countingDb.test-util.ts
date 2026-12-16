/**
 * Test support: a real knowledge-format SQLite connection behind a wrapper of the structural `LocalSqliteDb` that records every
 * `prepare` (by SQL text), so a test can count compiles (DEFER-G023, `statementCache.ts`). The caller closes what it opened.
 */

import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openLocalSqlite, type LocalSqliteDb } from '../node-local-sqlite.js';

export interface CountingDb {
    db: LocalSqliteDb;
    prepares: string[];
    /** Closes the connection and removes its folder. */
    dispose(): void;
}

export function countingDb(): CountingDb {
    const dir = mkdtempSync(join(tmpdir(), 'stmt-cache-'));
    const real = openLocalSqlite(join(dir, 'index.sqlite'), { busyTimeoutMs: 100, check: true, wal: true }).db;
    const prepares: string[] = [];
    const db: LocalSqliteDb = {
        exec: (sql) => real.exec(sql),
        prepare: (sql) => { prepares.push(sql); return real.prepare(sql); },
        close: () => real.close(),
    };
    return { db, prepares, dispose: () => { real.close(); rmSync(dir, { recursive: true, force: true }); } };
}
