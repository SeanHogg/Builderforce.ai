/**
 * Embedding a host index's cards again without holding its searches (OWN-G033). Vectors of two fingerprints are never
 * compared, so a changed embedder means every card is embedded again, on the user's own machine. Meanwhile the live index
 * answers from its exact and lexical tiers (its `tiers` say so) and takes writes as usual:
 *
 *   1. SNAPSHOT the live index (its bytes and digest) in the exclusive section, so between two writes.
 *   2. EMBED its cards into the {@link PartialVectors} store, outside the exclusive section and the read gate: cards an
 *      earlier attempt or round embedded cost nothing, and nothing is compacted.
 *   3. If the live digest is no longer the snapshot's, a write came in between: go round again from the live index as it is
 *      now. Only cards that are new since are embedded. After {@link OPEN_ROUNDS} rounds the last one holds the writes (never
 *      the searches), so it ends.
 *   4. COMPACT a second index from that last snapshot, ONCE, in the exclusive section: writes wait for it, so it cannot be out
 *      of date. Only the swap that lands it is behind the read gate.
 *
 * Every round starts from the live index, so no change is replayed and none can be lost, stale or resurrected, and the
 * index that lands is byte for byte what `compact()` gives for those cards.
 *
 * The same path gives vectors to the cards that were written while there was no usable embedder ({@link RebuildHost.unembedded}):
 * `compact()` embeds only those, and the vectors already stored stay.
 *
 * Vectors of a NEWER embedding revision than this host's engine are never replaced (`embeddingRevisions.ts`).
 *
 * One rebuild runs at a time in the process ({@link inTurn}): every index shares the one local model.
 *
 * A failure is reported and leaves the live index as it was. It is not retried here: the next idle pass runs the rebuild
 * again, and searches alone ask for such a pass only once {@link REBUILD_RETRY_MS} has gone by.
 */

import { loadKnowledgeIndex, type EmbedderPort } from '@seanhogg/builderforce-memory/knowledge';
import type { KnowledgeIndexFiles } from './contract.js';
import { holdsNewerVectors } from './embeddingRevisions.js';
import { HOST_EMBEDDER_OLDER_ENGINE, HOST_EMBEDDER_REBUILDING, HOST_EMBEDDER_REBUILT } from './hostEmbedder.js';
import { deletePartialVectors, PartialVectors } from './partialVectors.js';
import type { LoadedIndex } from './persistence.js';

/** Rounds that leave writes free; the one after them holds writes. */
export const OPEN_ROUNDS = 4;
/** After a failed rebuild, how long searches wait before they ask for an idle pass to retry it. */
export const REBUILD_RETRY_MS = 60_000;

/** What the rebuild needs of the host index. */
export interface RebuildHost {
    /** The live index, and the fingerprint of the embedder it is bound to. */
    live(): LoadedIndex;
    bound(): string | undefined;
    /** The live index holds cards written while its vectors could not be extended: they have none. */
    unembedded(): boolean;
    /** Runs `work` with no write part-way or starting. */
    exclusive<T>(work: () => Promise<T>): Promise<T>;
    /** Inside {@link exclusive}: `next`, whose cards all have vectors, becomes the live index, behind the read gate. */
    swap(next: LoadedIndex): Promise<void>;
    /** Inside {@link exclusive}: saves the live index if it may be; whether the file holds it now. */
    persist(): Promise<boolean>;
}

export interface EmbedderRebuildOptions {
    host: RebuildHost;
    rootId: string;
    /** Where the index lives; absent ⇒ an interrupted rebuild starts over. */
    files?: KnowledgeIndexFiles;
    path?: string;
    onError(e: unknown): void;
    /** Told when searches lose and get back the vector tier, and why. */
    notice?(e: Error): void;
}

/** Whether `index` has cards but its stored vectors are not its embedder's: it searches without them. */
export const lacksVectors = (index: LoadedIndex): boolean => index.size() > 0 && !index.tiers().includes('dense');

interface Snapshot {
    live: LoadedIndex;
    bytes: Uint8Array;
    digest: string;
}

/** The embedder changed again (or went away) during the rebuild: the pass that saw it decides what comes next. */
class RebuildSuperseded extends Error {}

let lastTurn: Promise<void> = Promise.resolve();
/** `work` (which never rejects) after every rebuild asked for before it, whichever index they are for. */
function inTurn(work: () => Promise<void>): Promise<void> {
    lastTurn = lastTurn.then(work);
    return lastTurn;
}

export class EmbedderRebuild {
    private current: { fingerprint: string; done: Promise<void> } | undefined;
    private failedAt: number | undefined;
    /** Partial files may be on disk: from an earlier session until a look says otherwise. */
    private leftovers: boolean;
    /** The live index last found to hold a newer revision's vectors, so later passes need not look again. */
    private newer: LoadedIndex | undefined;
    private toldNewer = false;

    constructor(private readonly o: EmbedderRebuildOptions) {
        this.leftovers = !!(o.files && o.path);
    }

    /** Gives every card of the live index a vector of `embedder`, joining such a run already going. Settles when it ends; never rejects. */
    run(embedder: EmbedderPort): Promise<void> {
        if (this.current?.fingerprint === embedder.fingerprint) return this.current.done;
        const entry = { fingerprint: embedder.fingerprint, done: Promise.resolve() };
        this.current = entry;
        entry.done = inTurn(() => this.rebuild(embedder)).then(() => { if (this.current === entry) this.current = undefined; });
        return entry.done;
    }

    /** A rebuild failed long enough ago for a search to ask for another try. */
    retryDue(): boolean {
        return this.failedAt !== undefined && Date.now() - this.failedAt >= REBUILD_RETRY_MS;
    }

    /** The file holds an index with current vectors: nothing will resume, so what an interrupted rebuild left is deleted. */
    async settled(): Promise<void> {
        if (!this.current) await this.deleteLeftovers(0);
    }

    private async deleteLeftovers(known: number): Promise<void> {
        const { files, path } = this.o;
        if (!this.leftovers || !files || !path) return;
        try {
            await deletePartialVectors(files, path, known);
            this.leftovers = false;
        } catch (e) {
            this.o.onError(e);
        }
    }

    /** Inside the exclusive section: the live index when it still needs `embedder`'s vectors; `seen` when it has not moved since. */
    private snapshot(embedder: EmbedderPort, seen?: Snapshot): Snapshot | undefined {
        const { host } = this.o;
        if (host.bound() !== embedder.fingerprint) throw new RebuildSuperseded();
        const live = host.live();
        if (live === this.newer || !(lacksVectors(live) || host.unembedded())) return undefined;
        const digest = live.digest();
        return seen?.digest === digest ? seen : { live, bytes: live.serialize(), digest };
    }

    private keepsNewer(snap: Snapshot, embedder: EmbedderPort): boolean {
        if (!lacksVectors(snap.live) || !holdsNewerVectors(snap.bytes, embedder)) return false;
        this.newer = snap.live;
        if (!this.toldNewer) {
            this.toldNewer = true;
            this.o.notice?.(new Error(
                `${HOST_EMBEDDER_OLDER_ENGINE}: the vectors stored for ${this.o.rootId} are from a newer engine than this app's (${embedder.fingerprint}); ` +
                'they are kept, and knowledge search here serves exact + lexical only. Update this app to use them',
            ));
        }
        return true;
    }

    private async rebuild(embedder: EmbedderPort): Promise<void> {
        const { host, rootId, files, path, onError, notice } = this.o;
        this.failedAt = undefined;
        let vectors: PartialVectors | undefined;
        try {
            let snap = await host.exclusive(async () => this.snapshot(embedder));
            if (!snap || this.keepsNewer(snap, embedder)) return;
            const searchesWithout = lacksVectors(snap.live);
            this.leftovers = !!(files && path);
            const made = vectors = await PartialVectors.open(embedder, files, path, onError);
            const check = (): void => {
                // Undefined for a moment while a dropped engine reloads: only another embedder supersedes.
                const bound = host.bound();
                if (bound !== undefined && bound !== embedder.fingerprint) throw new RebuildSuperseded();
            };
            const land = async (bytes: Uint8Array): Promise<void> => {
                const next = loadKnowledgeIndex(bytes, made.port(check));
                await next.compact();
                await host.swap(next);
                made.release();
                if (await host.persist()) await this.deleteLeftovers(made.fileCount);
            };
            if (searchesWithout) notice?.(new Error(
                `${HOST_EMBEDDER_REBUILDING}: the embedding model changed; embedding the knowledge cards of ${rootId} again ` +
                `(${made.size} already done by an earlier run); knowledge search serves exact + lexical until it ends`,
            ));
            for (let round = 0; snap && round < OPEN_ROUNDS; round++) {
                const from: Snapshot = snap;
                await made.fill(from.bytes, check);
                snap = await host.exclusive(async () => {
                    const now = this.snapshot(embedder, from);
                    if (now?.digest !== from.digest) return now;
                    await land(from.bytes);
                    return undefined;
                });
            }
            if (snap) await host.exclusive(async () => {
                const last = this.snapshot(embedder);
                if (!last) return;
                await made.fill(last.bytes, check);
                await land(last.bytes);
            });
            if (searchesWithout) notice?.(new Error(`${HOST_EMBEDDER_REBUILT}: the knowledge cards of ${rootId} are embedded; knowledge search uses their vectors again`));
        } catch (e) {
            if (e instanceof RebuildSuperseded) return;
            this.failedAt = Date.now();
            onError(e);
        } finally {
            vectors?.release();
        }
    }
}
