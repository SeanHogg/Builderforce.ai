import { cosineSimilarity } from "@seanhogg/builderforce-memory/retrieval";
import type { LocalSqliteDb } from "../node-local-sqlite.js";
import { cachedStatement } from "../node-knowledge/statementCache.js";
import { parseSqliteMemoryEmbedding, sqliteMemoryVectorBlob } from "./sqlite-memory-vector.js";

interface SnippetOptions {
  snippetMaxChars: number;
  truncateSnippet(text: string, maxChars: number): string;
}

export type SearchSource = string;

export type SearchRowResult = {
  id: string;
  path: string;
  startLine: number;
  endLine: number;
  score: number;
  snippet: string;
  source: SearchSource;
};

export async function searchVector(
  params: SnippetOptions & {
    db: LocalSqliteDb;
    vectorTable: string;
    providerModel: string;
    queryVec: number[];
    limit: number;
    ensureVectorReady: (dimensions: number) => Promise<boolean>;
    sourceFilterVec: { sql: string; params: SearchSource[] };
    sourceFilterChunks: { sql: string; params: SearchSource[] };
  },
): Promise<SearchRowResult[]> {
  if (params.queryVec.length === 0 || params.limit <= 0) {
    return [];
  }
  if (await params.ensureVectorReady(params.queryVec.length)) {
    const rows = params.db
      .prepare(
        `SELECT c.id, c.path, c.start_line, c.end_line, c.text,\n` +
          `       c.source,\n` +
          `       vec_distance_cosine(v.embedding, ?) AS dist\n` +
          `  FROM ${params.vectorTable} v\n` +
          `  JOIN chunks c ON c.id = v.id\n` +
          ` WHERE c.model = ?${params.sourceFilterVec.sql}\n` +
          ` ORDER BY dist ASC\n` +
          ` LIMIT ?`,
      )
      .all(
        sqliteMemoryVectorBlob(params.queryVec),
        params.providerModel,
        ...params.sourceFilterVec.params,
        params.limit,
      ) as Array<{
      id: string;
      path: string;
      start_line: number;
      end_line: number;
      text: string;
      source: SearchSource;
      dist: number;
    }>;
    return rows.map((row) => ({
      id: row.id,
      path: row.path,
      startLine: row.start_line,
      endLine: row.end_line,
      score: 1 - row.dist,
      snippet: params.truncateSnippet(row.text, params.snippetMaxChars),
      source: row.source,
    }));
  }

  const candidates = listChunks({
    db: params.db,
    providerModel: params.providerModel,
    sourceFilter: params.sourceFilterChunks,
  });
  const scored = candidates
    .map((chunk) => ({
      chunk,
      score: cosineSimilarity(params.queryVec, chunk.embedding),
    }))
    .filter((entry) => Number.isFinite(entry.score));
  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, params.limit)
    .map((entry) => ({
      id: entry.chunk.id,
      path: entry.chunk.path,
      startLine: entry.chunk.startLine,
      endLine: entry.chunk.endLine,
      score: entry.score,
      snippet: params.truncateSnippet(entry.chunk.text, params.snippetMaxChars),
      source: entry.chunk.source,
    }));
}

export function listChunks(params: {
  db: LocalSqliteDb;
  providerModel?: string;
  sourceFilter: { sql: string; params: SearchSource[] };
}): Array<{
  id: string;
  path: string;
  startLine: number;
  endLine: number;
  text: string;
  embedding: number[];
  source: SearchSource;
}> {
  const modelClause = params.providerModel === undefined ? "1 = 1" : "model = ?";
  const modelParams = params.providerModel === undefined ? [] : [params.providerModel];
  const rows = params.db
    .prepare(
      `SELECT id, path, start_line, end_line, text, embedding, source\n` +
        `  FROM chunks\n` +
        ` WHERE ${modelClause}${params.sourceFilter.sql}`,
    )
    .all(...modelParams, ...params.sourceFilter.params) as Array<{
    id: string;
    path: string;
    start_line: number;
    end_line: number;
    text: string;
    embedding: string;
    source: SearchSource;
  }>;

  return rows.map((row) => ({
    id: row.id,
    path: row.path,
    startLine: row.start_line,
    endLine: row.end_line,
    text: row.text,
    embedding: parseSqliteMemoryEmbedding(row.embedding),
    source: row.source,
  }));
}

export function findSqliteMemoryChunkFileHash(
  db: LocalSqliteDb,
  chunkId: string,
): string | undefined {
  // A fixed SQL text: compiled once per connection (DEFER-G023). The search queries above stay per-call prepares: their text
  // carries a caller-built source filter (`AND source IN (?, …)` sized by the sources), which must not grow the statement cache.
  const row = cachedStatement(
    db,
    `SELECT f.hash
       FROM chunks c
       JOIN files f ON f.path = c.path AND f.source = c.source
      WHERE c.id = ?`,
  ).get(chunkId) as { hash: string } | undefined;
  return row?.hash;
}

export async function searchKeyword(
  params: SnippetOptions & {
    db: LocalSqliteDb;
    ftsTable: string;
    providerModel: string | undefined;
    query: string;
    limit: number;
    sourceFilter: { sql: string; params: SearchSource[] };
    buildFtsQuery: (raw: string) => string | null;
    bm25RankToScore: (rank: number) => number;
  },
): Promise<Array<SearchRowResult & { textScore: number }>> {
  if (params.limit <= 0) {
    return [];
  }
  const ftsQuery = params.buildFtsQuery(params.query);
  if (!ftsQuery) {
    return [];
  }

  // When providerModel is undefined (FTS-only mode), search all models
  const modelClause = params.providerModel ? " AND model = ?" : "";
  const modelParams = params.providerModel ? [params.providerModel] : [];

  const rows = params.db
    .prepare(
      `SELECT id, path, source, start_line, end_line, text,\n` +
        `       bm25(${params.ftsTable}) AS rank\n` +
        `  FROM ${params.ftsTable}\n` +
        ` WHERE ${params.ftsTable} MATCH ?${modelClause}${params.sourceFilter.sql}\n` +
        `   AND EXISTS (SELECT 1 FROM chunks c WHERE c.id = ${params.ftsTable}.id)\n` +
        ` ORDER BY rank ASC\n` +
        ` LIMIT ?`,
    )
    .all(ftsQuery, ...modelParams, ...params.sourceFilter.params, params.limit) as Array<{
    id: string;
    path: string;
    source: SearchSource;
    start_line: number;
    end_line: number;
    text: string;
    rank: number;
  }>;

  return rows.map((row) => {
    const textScore = params.bm25RankToScore(row.rank);
    return {
      id: row.id,
      path: row.path,
      startLine: row.start_line,
      endLine: row.end_line,
      score: textScore,
      textScore,
      snippet: params.truncateSnippet(row.text, params.snippetMaxChars),
      source: row.source,
    };
  });
}
