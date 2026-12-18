/**
 * node-knowledge/changeRows.ts — the rows of one memory `RowChange` written to the knowledge file (`sqliteRows.ts`): the ONE
 * writer of a change, used by an `apply` (inside its `BEGIN IMMEDIATE`) and by a migration's `RowWriter` (inside its own
 * transaction). It runs synchronously: the caller owns the transaction, and the write lock is held only for these statements.
 * Every statement is compiled once per connection (`statementCache.ts`).
 */

import type { RowChange } from '@seanhogg/builderforce-memory/knowledge';
import type { LocalSqliteDb } from '../node-local-sqlite.js';
import { cachedStatement } from './statementCache.js';
import { deleteStatOf } from './statRows.js';

/** `update` overwrites a row; `keep` (a legacy import) never overwrites a row a newer review already wrote. */
type ChangeWriteMode = 'update' | 'keep';

/** Every write of `c`, upserts then deletes. The caller owns the transaction. */
export function writeChangeRows(db: LocalSqliteDb, c: RowChange, mode: ChangeWriteMode = 'update'): void {
    const st = (sql: string) => cachedStatement(db, sql);
    const onConflict = (key: string): string => (mode === 'keep' ? `ON CONFLICT(${key}) DO NOTHING` : `ON CONFLICT(${key}) DO UPDATE SET json = excluded.json`);
    const upScope = st(`INSERT INTO scope(root_id, json) VALUES (?, ?) ${onConflict('root_id')}`);
    const upFact = st(`INSERT INTO fact(root_id, "key", json) VALUES (?, ?, ?) ${onConflict('root_id, "key"')}`);
    const upRel = st(`INSERT INTO relation(root_id, from_ref, to_ref, kind, json) VALUES (?, ?, ?, ?, ?) ${onConflict('root_id, from_ref, to_ref, kind')}`);
    const upExt = st(`INSERT INTO extracted(hash, json) VALUES (?, ?) ${onConflict('hash')}`);
    const upRecheck = st('INSERT INTO recheck(hash) VALUES (?) ON CONFLICT(hash) DO NOTHING');
    for (const s of c.upserts.scopes) upScope.run(s.rootId, JSON.stringify(s));
    for (const [root, f] of c.upserts.facts) upFact.run(root, f.key, JSON.stringify(f));
    for (const [root, r] of c.upserts.relations) upRel.run(root, r.from, r.to, r.kind, JSON.stringify(r));
    for (const [h, e] of c.upserts.extracted) upExt.run(h, JSON.stringify(e));
    for (const h of c.upserts.recheck) upRecheck.run(h);
    const delScope = st('DELETE FROM scope WHERE root_id = ?');
    const delFact = st('DELETE FROM fact WHERE root_id = ? AND "key" = ?');
    const delRel = st('DELETE FROM relation WHERE root_id = ? AND from_ref = ? AND to_ref = ? AND kind = ?');
    const delExt = st('DELETE FROM extracted WHERE hash = ?');
    const delRecheck = st('DELETE FROM recheck WHERE hash = ?');
    // A removed root takes its stat manifest with it.
    for (const id of c.deletes.scopes) { delScope.run(id); deleteStatOf(db, id); }
    for (const [root, key] of c.deletes.facts) delFact.run(root, key);
    for (const [root, from, to, kind] of c.deletes.relations) delRel.run(root, from, to, kind);
    for (const h of c.deletes.extracted) delExt.run(h);
    for (const h of c.deletes.recheck) delRecheck.run(h);
}
