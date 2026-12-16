/**
 * DEFER-G023: the code-index memory's file writes (`sqlite-memory-write.ts`) and its chunk-hash lookup
 * (`sqlite-memory-search.ts` `findSqliteMemoryChunkFileHash`) compile each fixed statement ONCE per connection through the
 * shared statement cache. The search queries carry a caller-built source filter and stay per-call prepares (not counted here).
 */

import { afterEach, describe, expect, it } from "vitest";
import { localSqliteAvailable } from "../node-local-sqlite.js";
import { countingDb as openCounting, type CountingDb } from "../node-knowledge/countingDb.test-util.js";
import { deleteStaleIndexedPaths, ensureMemoryIndexSchema, findSqliteMemoryChunkFileHash, replaceSqliteMemoryFile } from "./sqlite-memory.js";

const ftsTable = "memory_fts";
/** Never created here (no sqlite-vec): its statements fail to compile, and a failed compile is never cached. */
const vectorTable = "memory_vec";

const opened: CountingDb[] = [];
afterEach(() => { for (const c of opened.splice(0)) c.dispose(); });

function memoryDb(): CountingDb {
  const c = openCounting();
  opened.push(c);
  ensureMemoryIndexSchema({ db: c.db, embeddingCacheTable: "embedding_cache", ftsTable, ftsEnabled: true });
  c.prepares.length = 0;
  return c;
}

const recompiled = (prepares: readonly string[]): string[] => [...new Set(prepares.filter((p, i) => prepares.indexOf(p) !== i))];
const file = (n: number) => ({ path: `m${n}.md`, source: "memory", hash: `file-${n}`, mtimeMs: n, size: 10 });
const chunk = (n: number) => ({ id: `chunk-${n}`, startLine: 1, endLine: 2, hash: `c${n}`, text: `text ${n}` });

describe.skipIf(!localSqliteAvailable())("SQLite memory index: one compiled statement per connection", () => {
  it("regression: replacing files and looking up chunk hashes compiles each statement once, and the rows land", () => {
    const { db, prepares } = memoryDb();
    for (let n = 0; n < 4; n++) {
      replaceSqliteMemoryFile({ db, file: file(n), chunks: [chunk(n)], ftsTable, model: "lexical", updatedAt: n });
      replaceSqliteMemoryFile({ db, file: file(n), chunks: [chunk(n)], ftsTable, model: "lexical", updatedAt: n + 1 });
      expect(findSqliteMemoryChunkFileHash(db, `chunk-${n}`)).toBe(`file-${n}`);
    }
    expect(prepares.length).toBeGreaterThan(0);
    expect(recompiled(prepares)).toEqual([]);
  });

  it("regression: the stale-path sweep compiles its fixed statements once; only the absent vector table's fail each time", () => {
    const { db, prepares } = memoryDb();
    for (let n = 0; n < 3; n++) replaceSqliteMemoryFile({ db, file: file(n), chunks: [chunk(n)], ftsTable, model: "lexical", updatedAt: n });
    prepares.length = 0;
    deleteStaleIndexedPaths({ db, source: "memory", activePaths: new Set(["m0.md"]), vectorTable, ftsTable, ftsEnabled: true, ftsAvailable: true });
    deleteStaleIndexedPaths({ db, source: "memory", activePaths: new Set(), vectorTable, ftsTable, ftsEnabled: true, ftsAvailable: true });
    expect(recompiled(prepares).filter((sql) => !sql.includes(vectorTable))).toEqual([]);
    expect(db.prepare("SELECT COUNT(*) AS n FROM files").get()).toEqual({ n: 0 });
    expect(findSqliteMemoryChunkFileHash(db, "chunk-0")).toBeUndefined();
  });
});
