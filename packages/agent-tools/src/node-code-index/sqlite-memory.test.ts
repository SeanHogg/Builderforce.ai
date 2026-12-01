import { describe, expect, it, vi } from "vitest";
import { localSqliteAvailable, openLocalSqlite } from "../node-local-sqlite.js";
import {
  deleteStaleIndexedPaths,
  ensureMemoryIndexSchema,
  findSqliteMemoryChunkFileHash,
  listChunks,
  loadSqliteVecExtension,
  replaceSqliteMemoryFile,
  searchKeyword,
  searchVector,
} from "./sqlite-memory.js";

const ftsTable = "memory_fts";
const filter = { sql: " AND source = ?", params: ["memory"] };
const truncateSnippet = (text: string, limit: number) => text.slice(0, limit);

describe.skipIf(!localSqliteAvailable())("SQLite memory index", () => {
  it("keeps old rows readable and shares the file replacement across lexical and vector models", async () => {
    const { db } = openLocalSqlite(":memory:", { busyTimeoutMs: 0 });
    try {
      db.exec("CREATE TABLE files (path TEXT PRIMARY KEY, hash TEXT, mtime INTEGER, size INTEGER)");
      db.exec("INSERT INTO files VALUES ('old.md', 'old-hash', 1, 3)");
      expect(
        ensureMemoryIndexSchema({
          db,
          embeddingCacheTable: "embedding_cache",
          ftsTable,
          ftsEnabled: true,
        }),
      ).toEqual({ ftsAvailable: true });
      expect(db.prepare("SELECT source FROM files WHERE path = 'old.md'").get()).toMatchObject({
        source: "memory",
      });

      const file = { path: "memory.md", source: "memory", hash: "file-hash", mtimeMs: 2, size: 30 };
      const old = {
        id: "vector-id",
        startLine: 1,
        endLine: 2,
        hash: "chunk-hash",
        text: "Shared term from the remote model",
        embedding: [1, 0],
      };
      replaceSqliteMemoryFile({ db, file, chunks: [old], ftsTable, model: "remote", updatedAt: 2 });
      expect(
        await searchVector({
          db,
          vectorTable: "memory_vec",
          providerModel: "remote",
          queryVec: [1, 0],
          limit: 3,
          snippetMaxChars: 7,
          ensureVectorReady: async () => false,
          sourceFilterVec: filter,
          sourceFilterChunks: filter,
          truncateSnippet,
        }),
      ).toEqual([
        {
          id: old.id,
          path: file.path,
          startLine: 1,
          endLine: 2,
          snippet: "Shared ",
          source: "memory",
          score: 1,
        },
      ]);

      replaceSqliteMemoryFile({
        db,
        file,
        chunks: [{ ...old, id: "lexical-id", embedding: undefined }],
        ftsTable,
        model: "fts-only",
        updatedAt: 3,
      });
      db.prepare(
        `INSERT INTO ${ftsTable} (text, id, path, source, model, start_line, end_line) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      ).run("Shared orphan", "orphan", "retired.md", "memory", "old", 1, 2);
      const hits = await searchKeyword({
        db,
        ftsTable,
        providerModel: undefined,
        query: "shared",
        limit: 3,
        snippetMaxChars: 20,
        sourceFilter: filter,
        buildFtsQuery: (query) => query,
        bm25RankToScore: () => 0.4,
        truncateSnippet,
      });
      expect(hits).toMatchObject([
        { id: "lexical-id", path: file.path, source: "memory", score: 0.4, textScore: 0.4 },
      ]);
      expect(db.prepare("SELECT id, embedding FROM chunks").all()).toEqual([
        { id: "lexical-id", embedding: "[]" },
      ]);
      expect(findSqliteMemoryChunkFileHash(db, "lexical-id")).toBe(file.hash);
      expect(findSqliteMemoryChunkFileHash(db, "vector-id")).toBeUndefined();
      expect(listChunks({ db, sourceFilter: filter })).toMatchObject([
        { id: "lexical-id", embedding: [] },
      ]);

      db.exec(
        "CREATE TRIGGER reject_chunk BEFORE INSERT ON chunks WHEN NEW.text = 'bad' BEGIN SELECT RAISE(ABORT, 'invalid chunk'); END",
      );
      expect(() =>
        replaceSqliteMemoryFile({
          db,
          file,
          chunks: [{ ...old, text: "bad" }],
          ftsTable,
          model: "remote",
          updatedAt: 4,
        }),
      ).toThrow("invalid chunk");
      expect(db.prepare("SELECT id FROM chunks").all()).toEqual([{ id: "lexical-id" }]);
      expect(db.prepare(`SELECT id FROM ${ftsTable} WHERE path = ?`).all(file.path)).toEqual([
        { id: "lexical-id" },
      ]);
      replaceSqliteMemoryFile({
        db, file: { ...file, path: "sessions/example.jsonl", source: "sessions" },
        chunks: [{ ...old, id: "session-id" }], ftsTable, model: "remote", updatedAt: 5,
      });
      deleteStaleIndexedPaths({
        db, source: "memory", activePaths: new Set(["old.md"]),
        vectorTable: "memory_vec", ftsTable, ftsEnabled: true, ftsAvailable: true,
      });
      expect(db.prepare("SELECT id FROM chunks").all()).toEqual([{ id: "session-id" }]);
      expect(db.prepare(`SELECT id FROM ${ftsTable} WHERE path = ?`).all(file.path)).toEqual([]);
      expect(db.prepare("SELECT path FROM files ORDER BY path").all()).toEqual([
        { path: "old.md" }, { path: "sessions/example.jsonl" },
      ]);
    } finally {
      db.close();
    }
  });
});

it("loads the configured sqlite-vec file and retains the package default fallback", async () => {
  const db = { enableLoadExtension: vi.fn(), loadExtension: vi.fn() };
  const sqliteVec = { getLoadablePath: vi.fn(() => "package/sqlite-vec"), load: vi.fn() };
  const loadModule = async () => sqliteVec;
  expect(
    await loadSqliteVecExtension({ db, extensionPath: "  custom/sqlite-vec  ", loadModule }),
  ).toEqual({ ok: true, extensionPath: "custom/sqlite-vec" });
  expect(db.enableLoadExtension).toHaveBeenCalledWith(true);
  expect(db.loadExtension).toHaveBeenCalledWith("custom/sqlite-vec");
  expect(sqliteVec.load).not.toHaveBeenCalled();
  expect(await loadSqliteVecExtension({ db, loadModule })).toEqual({
    ok: true,
    extensionPath: "package/sqlite-vec",
  });
  expect(sqliteVec.load).toHaveBeenCalledWith(db);
});
