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
 * One rebuild runs at a time in the process ({@link inTurn}): every index shares the one local model. And one app at a time
 * rebuilds one index (the `rebuild` lock, `indexLock.ts`): another one leaves it alone and looks again later, when it finds
 * the vectors in the file ({@link RebuildHost.takeIn}). Only the holder deletes partial files.
 *
 * A failure is reported and leaves the live index as it was. It is not retried here: the next idle pass runs the rebuild
 * again, and searches alone ask for such a pass only once {@link REBUILD_RETRY_MS} has gone by. A rebuild that landed but
 * could not be saved has not failed: the host saves again, and the partial files stay until it has.
 */

import type { EmbedderDeclaration, EmbedderPort } from '@seanhogg/builderforce-memory/knowledge';
import type { ReplicaLock } from '../replicaLock.js';
import { createTimeBudget } from '../timeBudgetedYield.js';
import type { KnowledgeIndexFiles } from './contract.js';
import { holdsNewerVectors } from './embeddingRevisions.js';
import { compactInSlices, digestInSlices, loadInSlices, serializeInSlices } from './engineSlices.js';
import { guardedSink } from './guardedSink.js';
import { HOST_EMBEDDER_OLDER_ENGINE, HOST_EMBEDDER_REBUILDING, HOST_EMBEDDER_REBUILT } from './hostEmbedder.js';
import { canLock, tryIndexLock } from './indexLock.js';
import { deletePartialVectors, listPartialVectors, PartialVectors } from './partialVectors.js';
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
    /** Inside {@link exclusive}: when another app has written the file since, its index with this session's own changes becomes the live one. */
    takeIn(): Promise<void>;
    /** Inside {@link exclusive}: `next`, whose cards all have vectors, becomes the live index, behind the read gate. */
    swap(next: LoadedIndex): Promise<void>;
    /** Inside {@link exclusive}: saves the live index if it may be; whether the file holds it now. It may take in another app's first. */
    persist(): Promise<boolean>;
}

export interface EmbedderRebuildOptions {
    chain?: readonly EmbedderDeclaration[];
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

/** What the notice says of texts longer than the model reads. */
function cutNote({ cut, unknown }: { cut: number; unknown: number }): string {
    const known = cut > 0 ? `; ${cut} card(s) are longer than the model reads, so their end is found by its words only` : '';
    return unknown > 0 ? `${known}; for ${unknown} card(s) it is not known whether their text was cut` : known;
}

/** The embedder changed again (or went away) during the rebuild: the pass that saw it decides what comes next. */
class RebuildSuperseded extends Error {}

let lastTurn: Promise<void> = Promise.resolve();
/** `work` after every rebuild asked for before it, whichever index they are for. One that fails does not stop the next. */
function inTurn(work: () => Promise<void>): Promise<void> {
    const mine = lastTurn.then(work);
    // The failure is `mine`'s caller's.
    lastTurn = mine.catch(() => undefined);
    return mine;
}

export class EmbedderRebuild {
    private current: { fingerprint: string; done: Promise<void> } | undefined;
    /** When a rebuild last failed, or found another app rebuilding; undefined: nothing to retry. */
    private stoppedAt: number | undefined;
    /** Partial files may be on disk: from an earlier session until a look says otherwise. */
    private leftovers: boolean;
    /** The live index last found to hold a newer revision's vectors, so later passes need not look again. */
    private newer: LoadedIndex | undefined;
    private toldNewer = false;
    private readonly report: (e: unknown) => void;
    private readonly notice: (e: Error) => void;

    constructor(private readonly o: EmbedderRebuildOptions) {
        this.leftovers = !!(o.files && o.path);
        this.report = guardedSink((e) => o.onError(e));
        this.notice = guardedSink(o.notice && ((e) => o.notice!(e)));
    }

    /** Gives every card of the live index a vector of `embedder`, joining such a run already going. Settles when it ends; never rejects. */
    run(embedder: EmbedderPort): Promise<void> {
        if (this.current?.fingerprint === embedder.fingerprint) return this.current.done;
        const entry = { fingerprint: embedder.fingerprint, done: Promise.resolve() };
        this.current = entry;
        entry.done = inTurn(() => this.rebuild(embedder)).catch(this.report).then(() => { if (this.current === entry) this.current = undefined; });
        return entry.done;
    }

    /** A rebuild stopped long enough ago for a search to ask for another try. */
    retryDue(): boolean {
        return this.stoppedAt !== undefined && Date.now() - this.stoppedAt >= REBUILD_RETRY_MS;
    }

    /** Every card has its vector: nothing to retry. Once that index is `saved` nothing will resume, and what an interrupted rebuild left is deleted. */
    async settled(saved: boolean): Promise<void> {
        if (this.current) return;
        this.stoppedAt = undefined;
        if (saved) await this.deleteLeftovers();
    }

    /** `held`: this rebuild's own lock, with the number of files it knows of. */
    private async deleteLeftovers(held?: { lock: ReplicaLock | undefined; known: number }): Promise<void> {
        const { files, path } = this.o;
        if (!this.leftovers || !files || !path) return;
        let own: ReplicaLock | undefined;
        try {
            if ((await listPartialVectors(files, path))?.length !== 0) {
                const lock = held ? held.lock : own = await tryIndexLock(files, path, 'rebuild');
                const alone = !!lock && lock.isFresh?.() !== false;
                // Another app is rebuilding: they may be its files.
                if (canLock(files) && !alone) return;
                await deletePartialVectors(files, path, alone, held?.known);
            }
            this.leftovers = false;
        } catch (e) {
            this.report(e);
        } finally {
            await own?.release();
        }
    }

    /** Whether the live index still needs a rebuild under `embedder`. */
    private needed(embedder: EmbedderPort): boolean {
        const { host } = this.o;
        if (host.bound() !== embedder.fingerprint) throw new RebuildSuperseded();
        const live = host.live();
        return live !== this.newer && (lacksVectors(live) || host.unembedded());
    }

    /** Inside the exclusive section: the live index when it still needs `embedder`'s vectors; `seen` when it has not moved since. */
    private async snapshot(embedder: EmbedderPort, seen?: Snapshot): Promise<Snapshot | undefined> {
        if (!this.needed(embedder)) return undefined;
        const live = this.o.host.live();
        const budget = createTimeBudget();
        const digest = await digestInSlices(live, budget);
        return seen?.digest === digest ? seen : { live, bytes: await serializeInSlices(live, budget), digest };
    }

    private keepsNewer(snap: Snapshot, embedder: EmbedderPort): boolean {
        if (!lacksVectors(snap.live) || !holdsNewerVectors(snap.bytes, embedder, this.o.chain)) return false;
        this.newer = snap.live;
        if (!this.toldNewer) {
            this.toldNewer = true;
            this.notice(new Error(
                `${HOST_EMBEDDER_OLDER_ENGINE}: the vectors stored for ${this.o.rootId} are from a newer engine than this app's (${embedder.fingerprint}); ` +
                'they are kept, and knowledge search here serves exact + lexical only. Update this app to use them',
            ));
        }
        return true;
    }

    private async rebuild(embedder: EmbedderPort): Promise<void> {
        const { host, files, path } = this.o;
        this.stoppedAt = undefined;
        let lock: ReplicaLock | undefined;
        try {
            if (!await host.exclusive(async () => this.needed(embedder))) return;
            if (files && path) {
                lock = await tryIndexLock(files, path, 'rebuild');
                if (!lock && canLock(files)) {
                    this.stoppedAt = Date.now();
                    return;
                }
            }
            await this.embedAll(embedder, lock);
        } catch (e) {
            if (e instanceof RebuildSuperseded) return;
            this.stoppedAt = Date.now();
            this.report(e);
        } finally {
            await lock?.release();
        }
    }

    private async embedAll(embedder: EmbedderPort, lock: ReplicaLock | undefined): Promise<void> {
        const { host, rootId, files, path } = this.o;
        let snap = await host.exclusive(async () => {
            await host.takeIn();
            return this.snapshot(embedder);
        });
        if (!snap || this.keepsNewer(snap, embedder)) return;
        const searchesWithout = lacksVectors(snap.live);
        this.leftovers = !!(files && path);
        const made = await PartialVectors.open(embedder, files, path, this.report, !!lock);
        let read = made.cutCards;
        const check = (): void => {
            // Undefined for a moment while a dropped engine reloads: only another embedder supersedes.
            const bound = host.bound();
            if (bound !== undefined && bound !== embedder.fingerprint) throw new RebuildSuperseded();
        };
        const land = async (bytes: Uint8Array): Promise<void> => {
            const budget = createTimeBudget();
            const next = await loadInSlices(bytes, made.port(check), budget);
            await compactInSlices(next, budget);
            // Before the swap: from there on a search's query goes through `next`'s embedder and is no card to keep.
            const known = made.fileCount;
            read = made.cutCards;
            made.release();
            await host.swap(next);
            try {
                // Saving may have taken in another app's index, whose cards need these vectors again: the files stay then.
                if (await host.persist() && !this.needed(embedder)) await this.deleteLeftovers({ lock, known });
            } catch (e) {
                if (!(e instanceof RebuildSuperseded)) this.report(e);
            }
        };
        try {
            if (searchesWithout) this.notice(new Error(
                `${HOST_EMBEDDER_REBUILDING}: the embedding model changed; embedding the knowledge cards of ${rootId} again ` +
                `(${made.size} already done by an earlier run); knowledge search serves exact + lexical until it ends`,
            ));
            for (let round = 0; snap && round < OPEN_ROUNDS; round++) {
                const from: Snapshot = snap;
                await made.fill(from.bytes, check, createTimeBudget());
                snap = await host.exclusive(async () => {
                    const now = await this.snapshot(embedder, from);
                    if (now?.digest !== from.digest) return now;
                    await land(from.bytes);
                    return undefined;
                });
            }
            if (snap) await host.exclusive(async () => {
                const last = await this.snapshot(embedder);
                if (!last) return;
                await made.fill(last.bytes, check, createTimeBudget());
                await land(last.bytes);
            });
        } finally {
            made.release();
        }
        if ((searchesWithout || read.cut > 0) && !await host.exclusive(async () => this.needed(embedder))) {
            this.notice(new Error(`${HOST_EMBEDDER_REBUILT}: the knowledge cards of ${rootId} are embedded; knowledge search uses their vectors again${cutNote(read)}`));
        }
    }
}
