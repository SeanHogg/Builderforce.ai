/**
 * node-knowledge/statementCache.ts — ONE prepared statement per (connection, SQL text) for the knowledge file (DEFER-G023).
 *
 * `db.prepare` compiles the SQL every call: on the extension host it was half the cost of a keyed body read and ten compiles
 * per `apply`. A statement is reusable (node:sqlite resets it on every run/get/all), so each connection keeps the ones it
 * compiled, keyed by the SQL text. The map is held WEAKLY by the connection object: a closed and dropped connection takes its
 * statements with it, and a new connection compiles its own. A schema change does not invalidate a statement (SQLite
 * re-prepares a stale one on its next step).
 *
 * Several modules share this cache: the knowledge rows (`sqliteRows`, `manifestBuffer`, `statRows`, `extractedSweep`), the
 * fact store (`factStoreRows`, `factCandidateRows`), the pre-images (`preimageRows`), the code-index memory and the VS Code
 * fact-store adapter. The map is bounded only because EVERY SQL text passed here is a fixed string (or one picked from a fixed
 * list). Never pass SQL built from an unbounded value (an `IN (?, ?, …)` list sized by the input, a caller-supplied name): such
 * a text would grow the map without bound — prepare it per call instead.
 */

/** Any connection whose `prepare` compiles a statement: `LocalSqliteDb` and the structural `DatabaseSync` shapes alike. */
export interface PreparingDb<Statement> {
    prepare(sql: string): Statement;
}

const byConnection = new WeakMap<object, Map<string, unknown>>();

/** The connection's compiled statement for `sql`, compiling it on first use. A failed compile is thrown and never cached. */
export function cachedStatement<Statement>(db: PreparingDb<Statement>, sql: string): Statement {
    let statements = byConnection.get(db);
    if (!statements) {
        statements = new Map();
        byConnection.set(db, statements);
    }
    let statement = statements.get(sql) as Statement | undefined;
    if (statement === undefined) {
        statement = db.prepare(sql);
        statements.set(sql, statement);
    }
    return statement;
}
