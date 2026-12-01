/** Node SQLite memory backend, including the runtime's existing on-disk schema and score semantics. */
export { ensureMemoryIndexSchema } from "./sqlite-memory-schema.js";
export {
  findSqliteMemoryChunkFileHash,
  listChunks,
  searchKeyword,
  searchVector,
  type SearchRowResult,
  type SearchSource,
} from "./sqlite-memory-search.js";
export {
  loadSqliteVecExtension,
  parseSqliteMemoryEmbedding,
  sqliteMemoryVectorBlob,
} from "./sqlite-memory-vector.js";
export {
  deleteStaleIndexedPaths,
  replaceSqliteMemoryFile,
  type SqliteMemoryChunk,
  type SqliteMemoryFile,
} from "./sqlite-memory-write.js";
