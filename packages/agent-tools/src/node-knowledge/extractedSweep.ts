/**
 * node-knowledge/extractedSweep.ts — collecting the `extracted` cache of a knowledge file (AE-G077 Phase 2), split out of
 * `sqliteRows.ts` (which re-exports it, so its importers are unchanged). Statements only, never a schema change; every write
 * goes through the store's own gate (`readOwn` / `writeOwn`).
 *
 * A manifest row whose JSON cannot be read names no hash: its bodies are collectable and re-extracted on demand. That is
 * REPORTED, never swallowed: through the caller's `onError`, else the store's `onUnreadableManifest` (the editor sets its sweep
 * log there). A sweep re-reads the manifests once per batch, so it reports each bad row ONCE per sweep, not once per batch.
 */

import type { LocalSqliteDb } from '../node-local-sqlite.js';
import { yieldToEventLoop } from '../knowledge/timeBudgetedYield.js';
import type { SqliteKnowledgeDb } from './sqliteRows.js';
import { cachedStatement } from './statementCache.js';

/** Extract rows deleted per transaction by {@link sweepExtracted}. */
export const EXTRACTED_SWEEP_BATCH = 500;

/** Told about a manifest row that could not be read (the error names its `source_id`; its cause is the parse error). */
export type UnreadableManifestReport = (error: unknown) => void;

/**
 * Every content hash (and analysis key) the manifests of EVERY root in the file name: the files manifest (`knowledge:<root>`) and
 * the analysis manifest (`knowledge:<root>:analysis`, its retained keys). The file holds all roots reviewed in a folder and the
 * `extracted` cache is shared by hash, so a sweep for one root must not collect what another root's manifest still names.
 */
export function manifestHashes(persistence: SqliteKnowledgeDb, onError?: UnreadableManifestReport): Promise<Set<string>> {
    const report = onError ?? persistence.onUnreadableManifest;
    return persistence.readOwn((db) => manifestHashesOf(db, report && ((_sourceId, error) => report(error))));
}

/** Told about one unreadable row: its `source_id` (for a once-per-sweep report) and the error naming it. */
type UnreadableRow = (sourceId: string, error: Error) => void;

/** {@link manifestHashes} over an open connection (a sweep batch re-reads it inside its own write transaction). */
function manifestHashesOf(db: LocalSqliteDb, onUnreadable: UnreadableRow | undefined): Set<string> {
    const out = new Set<string>();
    for (const r of cachedStatement(db, 'SELECT source_id, json FROM manifest').all() as Array<{ source_id: string; json: string }>) {
        try {
            for (const e of JSON.parse(r.json) as Array<{ hash?: unknown }>) if (typeof e?.hash === 'string') out.add(e.hash);
        } catch (cause) {
            // It names no hash (its bodies are collectable, re-extracted on demand), and the caller is told which row it was.
            onUnreadable?.(r.source_id, new Error(`knowledge manifest row "${r.source_id}" is unreadable: its hashes are not kept by the extract sweep`, { cause }));
        }
    }
    return out;
}

export interface ExtractedSweepOptions {
    /** Rows per write transaction; default {@link EXTRACTED_SWEEP_BATCH}. */
    batch?: number;
    /** Hands the event loop back between batches; default the shared `yieldToEventLoop` lap. */
    yieldTurn?: () => Promise<void>;
    /**
     * Told about an unreadable manifest row met by a batch's re-read (see {@link manifestHashes}), once per row per sweep.
     * Default: the store's `onUnreadableManifest`.
     */
    onError?: UnreadableManifestReport;
}

/**
 * Collects the `extracted` cache: deletes every row whose key (the content hash it was made from) is in NEITHER keep-set — the
 * hashes of the files currently listed, and the retained keys (the analysis manifest's, see {@link manifestHashes}). Keys only:
 * no body is read. Rows go in bounded transactions with a yield between them, so the write lock and the host thread are held
 * for one batch at a time. A body deleted that a file still needs is re-extracted by the next review (a cache miss). Adds
 * statements only, never a schema change. Returns how many rows were deleted.
 */
export async function sweepExtracted(
    persistence: SqliteKnowledgeDb,
    keep: { listed: Iterable<string>; retained: Iterable<string> },
    opts: ExtractedSweepOptions = {},
): Promise<number> {
    const kept = new Set<string>([...keep.listed, ...keep.retained]);
    const doomed = await persistence.readOwn((db) => (cachedStatement(db, 'SELECT hash FROM extracted').all() as Array<{ hash: string }>).map((r) => r.hash).filter((h) => !kept.has(h)));
    const batch = Math.max(1, opts.batch ?? EXTRACTED_SWEEP_BATCH);
    const yieldTurn = opts.yieldTurn ?? yieldToEventLoop;
    const onUnreadable = oncePerRow(opts.onError ?? persistence.onUnreadableManifest);
    let deleted = 0;
    for (let i = 0; i < doomed.length; i += batch) {
        const chunk = doomed.slice(i, i + batch);
        await persistence.writeOwn((db) => {
            // Another window may have written a manifest since `doomed` was computed: re-read the manifests inside this write
            // transaction and spare any hash a current manifest row names.
            const named = manifestHashesOf(db, onUnreadable);
            const del = cachedStatement(db, 'DELETE FROM extracted WHERE hash = ?');
            for (const hash of chunk) if (!named.has(hash)) { del.run(hash); deleted += 1; }
        });
        if (i + batch < doomed.length) await yieldTurn();
    }
    return deleted;
}

/** `report`, told about each unreadable row once however many batches re-read it (undefined when there is no one to tell). */
function oncePerRow(report: UnreadableManifestReport | undefined): UnreadableRow | undefined {
    if (!report) return undefined;
    const reported = new Set<string>();
    return (sourceId, error) => {
        if (reported.has(sourceId)) return;
        reported.add(sourceId);
        report(error);
    };
}
