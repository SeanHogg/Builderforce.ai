/**
 * node-knowledge-store.ts — the Node knowledge store: one SQLite file per workspace folder is the system of record for the
 * local knowledge graph (G03, PRD 41 B4). Node-only; published behind its own export condition.
 *
 * - {@link nodeKnowledgeStore}: memory's `localSnapshotStore` in row mode over `<folder>/.builderforce/cache/knowledge/index.sqlite`,
 *   plus the review's `IngestManifest` on the same connection (its writes commit in the same transaction as the facts).
 * - {@link nodeKnowledgeReader}: the same file through its own READ-ONLY connection (a reader on another thread).
 * - {@link nodeIngestManifest}: the manifest alone, for a host with no local fact store (on-prem reviews into the platform).
 * - {@link migrateLegacyKnowledge}: imports a root's old `.builderforce/knowledge/<stem>.*` files, once.
 * - `hashCache` (the plan's stat manifest, `node-knowledge/statRows.ts`) and {@link gitIndexHints} (the git fast path): what a
 *   Node host hands `createFsDirectorySource` so a re-plan re-reads only what changed (PRD 41 B2).
 *
 * A folder holds every root reviewed in it (rows carry their root id), so a host opens ONE store per folder and shares it.
 */

import { existsSync } from 'node:fs';
import { localSnapshotStore, type HashCache, type LocalSnapshotStore } from '@seanhogg/builderforce-memory/knowledge';
import type { IngestManifest } from '@seanhogg/builderforce-memory/ingest';
import { bufferedManifest, ManifestBuffer } from './node-knowledge/manifestBuffer.js';
import { knowledgeDbPath, openKnowledgeDb, KNOWLEDGE_BUSY_TIMEOUT_MS } from './node-knowledge/openKnowledgeDb.js';
import { SqliteKnowledgeDb } from './node-knowledge/sqliteRows.js';
import { openLocalSqlite } from './node-local-sqlite.js';
import { sqliteHashCache } from './node-knowledge/statRows.js';
import type { WalCheckpointRunner } from './node-knowledge/walCheckpoint.js';

export { gitBlobId, gitIndexHints, walkGitIndexHints } from './node-knowledge/gitIndexHints.js';
export { migrateLegacyKnowledge, type MigrationOptions, type MigrationResult } from './node-knowledge/legacyMigration.js';
export { knowledgeDbPath, KNOWLEDGE_BUSY_TIMEOUT_MS } from './node-knowledge/openKnowledgeDb.js';
export { PREIMAGE_RETENTION_MS, putPreimages, readPreimages, sweepPreimages, unpinPreimages, type PreimageWrite } from './node-knowledge/preimageRows.js';
export type { SqliteKnowledgeDb } from './node-knowledge/sqliteRows.js';
export { checkpointKnowledgeFile, VACUUM_FREE_SPACE_FACTOR, vacuumKnowledgeFile, vacuumSpace, type VacuumSpace } from './node-knowledge/vacuumFile.js';
export { WAL_CHECKPOINT_THRESHOLD_BYTES, type WalCheckpointOutcome, type WalCheckpointRunner } from './node-knowledge/walCheckpoint.js';
export { EXTRACTED_SWEEP_BATCH, manifestHashes, sweepExtracted, type ExtractedSweepOptions, type UnreadableManifestReport } from './node-knowledge/extractedSweep.js';
export { sqliteFactStore } from './node-knowledge/factStoreRows.js';
export { memoryCandidateRows, sqliteCandidateRows, type CandidateRowsPort, type StoredCandidates } from './node-knowledge/factCandidateRows.js';

export interface NodeKnowledgeStore {
    store: LocalSnapshotStore;
    manifest: IngestManifest;
    /** The file's persistence: what {@link migrateLegacyKnowledge} imports into. */
    persistence: SqliteKnowledgeDb;
    /** The plan's stat manifest in the same file (PRD 41 B2): a directory source's `hashCache`. Never written on a newer format. */
    hashCache: HashCache;
    /** `wal`, or `delete` on a network share. */
    journalMode: string;
    /** Set when the file was corrupt: where its bytes were moved. The store started empty; the next review re-indexes. */
    recoveredFrom?: string;
    /** True when the file was written by a newer format: it is read-only here (every write throws `knowledge_index_format_newer`). */
    formatNewer: boolean;
    /** Waits for the write-ahead log's checkpoint in flight and runs one more (off the host's thread when a runner is set); call before {@link close}. Never rejects. Optional only so hand-built fakes stay valid. */
    checkpointWal?(): Promise<void>;
    close(): void;
}

/**
 * How long a `batched` review holds rows before a checkpoint commits them (memory's default, named so the reload window below
 * follows it). The store's `reloadEveryMs` is the same window: another window's commits cost this one at most one reload per checkpoint.
 */
export const KNOWLEDGE_CHECKPOINT_MS = 30_000;

export interface NodeKnowledgeStoreOptions {
    busyTimeoutMs?: number;
    /** Hears of every failure the store recovers from on its own (a failed checkpoint, a failed changed-elsewhere check). */
    onError?(err: unknown): void;
    /**
     * Runs the write-ahead log's PASSIVE checkpoint off the host's thread (the editor: its knowledge-file worker). A failed run is
     * reported and retried at the next threshold of growth; only several failures in a row move it to this connection at idle.
     * Without a runner (on-prem) it always runs on this connection at the host's next idle turn (`walCheckpoint.ts`).
     */
    checkpointRunner?: WalCheckpointRunner;
}

export function nodeKnowledgeStore(folderDir: string, opts: NodeKnowledgeStoreOptions = {}): NodeKnowledgeStore {
    const { persistence, buffer, journalMode, recoveredFrom, walCheckpoint } = openKnowledgeDb(folderDir, opts.busyTimeoutMs ?? KNOWLEDGE_BUSY_TIMEOUT_MS);
    if (walCheckpoint) {
        walCheckpoint.runner = opts.checkpointRunner;
        if (opts.onError) walCheckpoint.onError = opts.onError;
    }
    const store = localSnapshotStore(undefined, {
        rows: persistence,
        checkpointMs: KNOWLEDGE_CHECKPOINT_MS,
        reloadEveryMs: KNOWLEDGE_CHECKPOINT_MS,
        // Passed through as is: memory's store already guards a throwing handler (it logs 'builderforce-memory: onError threw').
        onError: opts.onError,
    });
    // A manifest write rides with the facts: persist whatever is dirty now (the apply drains the buffer); with nothing dirty it commits alone.
    const manifest = bufferedManifest(buffer, persistence, () => store.batched((flush) => flush()));
    return { store, manifest, persistence, hashCache: sqliteHashCache(persistence), journalMode, formatNewer: persistence.formatNewer, ...(recoveredFrom ? { recoveredFrom } : {}),
        checkpointWal: () => walCheckpoint?.flush() ?? Promise.resolve(),
        close: () => persistence.close() };
}

/** A folder's knowledge file opened READ-ONLY: the store and manifest a second reader of the file uses. */
export interface NodeKnowledgeReader {
    store: LocalSnapshotStore;
    manifest: IngestManifest;
    /** Drops the extract bodies the store holds after a build (they reload lazily), so a long-lived reader does not keep a whole repository's. */
    releaseExtracted(): Promise<boolean>;
    close(): void;
}

/**
 * The folder's knowledge file through its OWN read-only connection, for a reader on another thread (the VS Code extension's
 * graph worker) beside the writer that owns the file. It never creates, migrates, recovers or writes the file: undefined when
 * there is no file yet. It reads what is COMMITTED — a writer that holds rows back (a `batched` review) flushes them first
 * when the reader must see them. A store's `fresh()` reloads when the writer's generation moves, so one reader serves many reads.
 */
export function nodeKnowledgeReader(folderDir: string, opts: { busyTimeoutMs?: number } = {}): NodeKnowledgeReader | undefined {
    const path = knowledgeDbPath(folderDir);
    if (!existsSync(path)) return undefined;
    const { db } = openLocalSqlite(path, { readOnly: true, busyTimeoutMs: opts.busyTimeoutMs ?? KNOWLEDGE_BUSY_TIMEOUT_MS });
    const buffer = new ManifestBuffer();
    let persistence: SqliteKnowledgeDb;
    try {
        // The writer created the schema; on a read-only connection its `IF NOT EXISTS` statements write nothing.
        persistence = new SqliteKnowledgeDb(db, buffer);
    } catch (err) {
        try { db.close(); } catch { /* already unusable */ }
        throw err;
    }
    const store = localSnapshotStore(undefined, { rows: persistence });
    // The buffer stays empty (a reader never sets): every `get` reads the committed row.
    const manifest = bufferedManifest(buffer, persistence);
    return { store, manifest, releaseExtracted: () => store.releaseExtracted(), close: () => persistence.close() };
}

/** The manifest alone, committing directly (no fact store to ride with). */
export function nodeIngestManifest(folderDir: string, opts: { busyTimeoutMs?: number } = {}): IngestManifest & { persistence: SqliteKnowledgeDb; close(): void } {
    const { persistence, buffer } = openKnowledgeDb(folderDir, opts.busyTimeoutMs ?? KNOWLEDGE_BUSY_TIMEOUT_MS);
    return { ...bufferedManifest(buffer, persistence), persistence, close: () => persistence.close() };
}
