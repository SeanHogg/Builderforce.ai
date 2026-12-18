/**
 * node-knowledge/knowledgeSchema.ts — the knowledge file's tables and its format stamp (G03, PRD 41 B4), split out of
 * `sqliteRows.ts` (which re-exports them, so its importers are unchanged). `stat` is ADDITIVE (see `statRows.ts`): it does not
 * move {@link FORMAT_VERSION}.
 */

import type { LocalSqliteDb } from '../node-local-sqlite.js';
import { cachedStatement } from './statementCache.js';

export const FORMAT_VERSION = '1';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS meta(k TEXT PRIMARY KEY, v TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS scope(root_id TEXT PRIMARY KEY, json TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS fact(root_id TEXT NOT NULL, "key" TEXT NOT NULL, json TEXT NOT NULL, PRIMARY KEY(root_id, "key")) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS relation(root_id TEXT NOT NULL, from_ref TEXT NOT NULL, to_ref TEXT NOT NULL, kind TEXT NOT NULL, json TEXT NOT NULL, PRIMARY KEY(root_id, from_ref, to_ref, kind)) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS recheck(hash TEXT PRIMARY KEY) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS extracted(hash TEXT PRIMARY KEY, json TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS manifest(source_id TEXT PRIMARY KEY, json TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS stat(root_id TEXT NOT NULL, path TEXT NOT NULL, size INTEGER NOT NULL, mtime_ns TEXT NOT NULL, file_id TEXT, hash TEXT NOT NULL, git_blob TEXT, PRIMARY KEY(root_id, path)) WITHOUT ROWID;
`;

/** The format a file was written with (0 for a new file with no `meta` table yet; any other failure, e.g. SQLITE_BUSY, is rethrown). The ONE reader. */
export function readFormat(db: LocalSqliteDb): number {
    try {
        const row = cachedStatement(db, "SELECT v FROM meta WHERE k = 'format'").get() as { v: string } | undefined;
        return Number(row?.v ?? 0);
    } catch (err) {
        // Only "no meta table yet" means a new file; a busy or failing file is not a new file.
        if (/no such table: meta/i.test(err instanceof Error ? err.message : String(err))) return 0;
        throw err;
    }
}

/** Creates the tables (idempotent). */
export function ensureSchema(db: LocalSqliteDb): void { db.exec(SCHEMA); }
