import type { LocalSqliteDb } from "../node-local-sqlite.js";
import { sqliteMemoryVectorBlob } from "./sqlite-memory-vector.js";
// Every statement is compiled once per connection (DEFER-G023): the SQL texts are fixed, and the only interpolated parts are the
// host's trusted vector/FTS table names, one each per connection, so the cache stays bounded.
import { cachedStatement } from "../node-knowledge/statementCache.js";

export interface SqliteMemoryFile {
  path: string;
  source: string;
  hash: string;
  mtimeMs: number;
  size: number;
}

export interface SqliteMemoryChunk {
  id: string;
  startLine: number;
  endLine: number;
  hash: string;
  text: string;
  embedding?: readonly number[];
}

function atomicFileChange(db: LocalSqliteDb, change: () => void): void {
  db.exec("SAVEPOINT change_memory_file");
  try {
    change();
    db.exec("RELEASE change_memory_file");
  } catch (error) {
    try {
      db.exec("ROLLBACK TO change_memory_file");
      db.exec("RELEASE change_memory_file");
    } catch {
      // error-logging: a failed rollback is secondary; the original change error below is the one the caller must see.
    }
    throw error;
  }
}

const SQL_IDENTIFIER = /^[A-Za-z_][A-Za-z0-9_]*$/;

/** SQLite cannot bind table names, so host-supplied names are validated before interpolation. */
function assertSqlIdentifier(name: string | undefined): void {
  if (name !== undefined && !SQL_IDENTIFIER.test(name)) {
    throw new Error(`Invalid SQLite table name: ${name}`);
  }
}

function clearFileChunks(db: LocalSqliteDb, file: Pick<SqliteMemoryFile, "path" | "source">, vectorTable?: string, ftsTable?: string): void {
  if (vectorTable) {
    try {
      cachedStatement(db,
        `DELETE FROM ${vectorTable} WHERE id IN (SELECT id FROM chunks WHERE path = ? AND source = ?)`,
      ).run(file.path, file.source);
    } catch {
      // Some sqlite-vec versions only support removing individual IDs.
      try {
        const rows = cachedStatement(db, "SELECT id FROM chunks WHERE path = ? AND source = ?").all(file.path, file.source) as Array<{ id: string }>;
        const remove = cachedStatement(db, `DELETE FROM ${vectorTable} WHERE id = ?`);
        for (const { id } of rows) remove.run(id);
      } catch {
        // error-logging: optional sqlite-vec extension/table unavailable in this host
      }
    }
  }
  if (ftsTable) cachedStatement(db, `DELETE FROM ${ftsTable} WHERE path = ? AND source = ?`).run(file.path, file.source);
  cachedStatement(db, "DELETE FROM chunks WHERE path = ? AND source = ?").run(file.path, file.source);
}

/** Replace one file's rows together while retaining the existing SQLite index format. */
export function replaceSqliteMemoryFile(params: {
  db: LocalSqliteDb;
  file: SqliteMemoryFile;
  model: string;
  chunks: readonly SqliteMemoryChunk[];
  updatedAt: number;
  /** Trusted host table name. Supply it only after vector loading and table initialization. */
  vectorTable?: string;
  /** Trusted host table name. Supply it only when FTS is available. */
  ftsTable?: string;
}): void {
  const { db, file, model, chunks, updatedAt, vectorTable, ftsTable } = params;
  assertSqlIdentifier(vectorTable);
  assertSqlIdentifier(ftsTable);
  atomicFileChange(db, () => {
    clearFileChunks(db, file, vectorTable, ftsTable);

    const insertChunk = cachedStatement(db,
      `INSERT INTO chunks (id, path, source, start_line, end_line, hash, model, text, embedding, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         hash=excluded.hash,
         model=excluded.model,
         text=excluded.text,
         embedding=excluded.embedding,
         updated_at=excluded.updated_at`,
    );
    // Prepare the per-id delete first: stale vector rows are removed before replacements land.
    const removeVector = vectorTable && cachedStatement(db, `DELETE FROM ${vectorTable} WHERE id = ?`);
    const insertVector =
      vectorTable && cachedStatement(db, `INSERT INTO ${vectorTable} (id, embedding) VALUES (?, ?)`);
    const insertFts =
      ftsTable &&
      cachedStatement(db,
        `INSERT INTO ${ftsTable} (text, id, path, source, model, start_line, end_line) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      );
    for (const { id, startLine, endLine, hash, text, embedding = [] } of chunks) {
      insertChunk.run(
        id,
        file.path,
        file.source,
        startLine,
        endLine,
        hash,
        model,
        text,
        JSON.stringify(embedding),
        updatedAt,
      );
      if (insertVector && embedding.length > 0) {
        try {
          removeVector && removeVector.run(id);
        } catch {
          // error-logging: extension cannot delete an absent ID; the insert stays authoritative
        }
        insertVector.run(id, sqliteMemoryVectorBlob(embedding));
      }
      if (insertFts) insertFts.run(text, id, file.path, file.source, model, startLine, endLine);
    }
    cachedStatement(db,
      `INSERT INTO files (path, source, hash, mtime, size) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(path) DO UPDATE SET
         source=excluded.source,
         hash=excluded.hash,
         mtime=excluded.mtime,
         size=excluded.size`,
    ).run(file.path, file.source, file.hash, file.mtimeMs, file.size);
  });
}

export function deleteStaleIndexedPaths(params: {
  db: LocalSqliteDb;
  source: string;
  activePaths: ReadonlySet<string>;
  vectorTable: string;
  ftsTable: string;
  ftsEnabled: boolean;
  ftsAvailable: boolean;
}): void {
  const { db, source, activePaths, vectorTable, ftsTable, ftsEnabled, ftsAvailable } = params;
  assertSqlIdentifier(vectorTable);
  assertSqlIdentifier(ftsTable);
  const rows = cachedStatement(db, "SELECT path FROM files WHERE source = ?").all(source) as Array<{ path: string }>;
  for (const { path } of rows) {
    if (activePaths.has(path)) continue;
    atomicFileChange(db, () => {
      clearFileChunks(db, { path, source }, vectorTable, ftsEnabled && ftsAvailable ? ftsTable : undefined);
      cachedStatement(db, "DELETE FROM files WHERE path = ? AND source = ?").run(path, source);
    });
  }
}
