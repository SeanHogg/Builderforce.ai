/**
 * What a host index does while the host is quiet (`hostIndex.ts`): it follows the embedder, compacts, saves and has missing
 * vectors made.
 *
 *   - REBIND: a changed embedder fingerprint (a warm model appeared, or another one) ⇒ the stored state under that one; where
 *     the stored vectors are not its own, every card is embedded again BESIDE the live index (`embedderRebuild.ts`), which goes
 *     on answering from its exact and lexical tiers and taking writes. The engine never mixes fingerprints.
 *   - COMPACT: churn over 10% since the last compaction (it embeds nothing: a written card has its vector already).
 *   - SAVE when the digest moved, atomically, and only over a file the live engine succeeds (`hostIndexStore.ts`).
 *   - TAKE IN: another app has written the file since ⇒ its index becomes the live one, with the cards this session changed
 *     and removed since its last save put on top. Its other cards, and vectors of a newer revision than this host's, stay.
 *
 * Queries wait only for a swap or that compaction (behind the read gate), never for an embedding of the whole index, the idle
 * schedule or the write. All of it runs in the host's exclusive section, so between two writes.
 */

import type { EmbedderPort, IndexDoc } from '@seanhogg/builderforce-memory/knowledge';
import { createTimeBudget } from '../timeBudgetedYield.js';
import { upsertBudget, upsertInSlices } from './cooperativeUpsert.js';
import { withEmbedDeadline } from './embedDeadline.js';
import { acceptsPort, indexChain } from './embeddingRevisions.js';
import { EmbedderRebuild, lacksVectors, REBUILD_RETRY_MS } from './embedderRebuild.js';
import { compactInSlices, loadInSlices, serializeInSlices, takeTerms } from './engineSlices.js';
import { recordStoredSignatures, type GraphRecords } from './hostIndexGraph.js';
import type { HostIndexOptions } from './hostIndexOptions.js';
import type { PersistedIndexStore } from './hostIndexStore.js';
import type { LoadedIndex } from './persistence.js';
import type { ReadGate } from './readGate.js';

/** Churn share since the last compaction that triggers the next one. */
export const COMPACT_CHURN = 0.1;
/** Times one save takes in another app's index before it gives up for now. */
const TAKE_IN_TRIES = 5;

/** The live engine and what the host knows of it. */
export interface LiveEngine {
    /** Undefined before the first load and after the engine was dropped. */
    index: LoadedIndex | undefined;
    /** The fingerprint of the embedder it is bound to (undefined: none). */
    bound: string | undefined;
    /** It keeps stored vectors, and holds cards written while they could not be extended: those have none yet. */
    unembedded: boolean;
    /** Cards changed since its last compaction. */
    churn: number;
}

export interface UpkeepHost {
    readonly live: LiveEngine;
    readonly store: PersistedIndexStore;
    readonly records: GraphRecords;
    readonly gate: ReadGate;
    /** Claims a review is still comparing: not knowledge yet. */
    readonly provisional: ReadonlySet<string>;
    /** Runs `work` with no write part-way or starting. */
    exclusive<T>(work: () => Promise<T>): Promise<T>;
    dropEngine(): void;
    report(e: unknown): void;
}

/**
 * Vectors were made for its cards, but none was coded: an index never compacted. A card written while the embedder was away
 * looks like any other there, so the next compaction has to go through the rebuild, which finds it.
 */
const neverCoded = (index: LoadedIndex): boolean => index.size() > 0 && !lacksVectors(index) && index.storage().nodes === 0;

export class HostIndexUpkeep {
    private readonly rebuild: EmbedderRebuild;
    private readonly chain: ReturnType<typeof indexChain>;
    private refusedFingerprint: string | undefined;
    /** What this session changed since its last save: the card, or undefined for a removed one. */
    private readonly unsaved = new Map<string, IndexDoc | undefined>();
    /** When the last save failed; undefined once one succeeds. */
    private saveFailedAt: number | undefined;

    constructor(private readonly o: HostIndexOptions, private readonly host: UpkeepHost) {
        const { live, gate } = host;
        this.chain = indexChain(o.embeddingHost);
        this.rebuild = new EmbedderRebuild({
            chain: this.chain,
            rootId: o.rootId, onError: host.report,
            ...(o.files ? { files: o.files } : {}), ...(o.path ? { path: o.path } : {}), ...(o.notice ? { notice: o.notice } : {}),
            host: {
                live: () => live.index!,
                bound: () => live.bound,
                unembedded: () => live.unembedded,
                exclusive: (work) => host.exclusive(work),
                takeIn: async () => { if (await host.store.changedOnDisk(createTimeBudget())) await this.takeIn(); },
                swap: async (next) => {
                    await gate.write(async () => {
                        takeTerms(next, live.index);
                        live.index = next;
                    });
                    live.churn = 0;
                    live.unembedded = false;
                },
                persist: () => this.persist(),
            },
        });
    }

    async warmEmbedder(): Promise<EmbedderPort | undefined> {
        const warm = await this.o.embedder?.().catch(() => undefined);
        if (warm && !acceptsPort(warm, this.chain)) {
            if (this.refusedFingerprint !== warm.fingerprint) {
                this.refusedFingerprint = warm.fingerprint;
                this.host.report(new Error(`Incompatible embedding revision for this host: ${warm.fingerprint}`));
            }
            return undefined;
        }
        this.refusedFingerprint = undefined;
        return warm && withEmbedDeadline(warm, this.o.embedDeadlineMs);
    }

    /** The engine was just loaded from the file, bound to `embedder`. */
    async loaded(index: LoadedIndex, embedder: EmbedderPort | undefined): Promise<void> {
        const { live, store } = this.host;
        live.unembedded = index.storage().nodes > 0 ? await store.hasUnembedded() : !!embedder && neverCoded(index);
    }

    /** The live engine was replaced or created: what it still needs is done as soon as the host is quiet. */
    begin(): void {
        // An index an earlier generation's file held is saved under this one's name.
        if (this.lacking(this.host.live.bound !== undefined) || this.host.store.imported) this.schedule();
    }

    /** The engine was dropped with its revision. */
    dropped(): void {
        this.unsaved.clear();
    }

    /** Cards the engine was just given, and ids just removed from it. */
    wrote(cards: readonly IndexDoc[], removed: Iterable<string>): void {
        // With no file there is nothing to put them on.
        if (!this.o.files || !this.o.path) return;
        for (const card of cards) this.unsaved.set(card.id, card);
        for (const id of removed) this.unsaved.set(id, undefined);
    }

    /** Cards were just written: without the vector tier they got no vector, which matters where stored ones are kept. */
    noteUnembedded(index: LoadedIndex): void {
        if (lacksVectors(index) && index.storage().nodes > 0) this.host.live.unembedded = true;
    }

    schedule(): void {
        this.o.idle(async () => {
            const rebuilt = await this.pass();
            if (!this.o.detachRebuild) await rebuilt.done;
        });
    }

    /** A query noticed the warm embedder differs from the bound one, or a rebuild or a save failed a while ago: run on idle. */
    async notice(): Promise<void> {
        if (this.saveFailedAt !== undefined && Date.now() - this.saveFailedAt >= REBUILD_RETRY_MS) return this.schedule();
        if (!this.o.embedder) return;
        const now = await this.warmEmbedder();
        if (now?.fingerprint !== this.host.live.bound || (now && this.rebuild.retryDue())) this.schedule();
    }

    /** One idle pass. `done` settles with the rebuild it started or joined, if any (wrapped: an async function would wait for a bare promise). */
    async pass(): Promise<{ done: Promise<void> }> {
        const embedder = await this.host.exclusive(() => this.idlePass());
        return { done: embedder ? this.rebuild.run(embedder) : Promise.resolve() };
    }

    /** Whether cards of the live index still need vectors its embedder, if it has one, can make. */
    private lacking(hasEmbedder: boolean): boolean {
        const { live } = this.host;
        return hasEmbedder && !!live.index && (live.unembedded || lacksVectors(live.index));
    }

    /** Rebinds, compacts on churn and saves. Returns the embedder the index's cards still need vectors of, if any. */
    private async idlePass(): Promise<EmbedderPort | undefined> {
        const { live, gate } = this.host;
        // Fetched before the gate: the embedder port may itself read the index (the read rule, `readGate.ts`).
        const embedder = await this.warmEmbedder();
        const budget = createTimeBudget();
        if (embedder?.fingerprint !== live.bound) {
            // Rebind: the stored state under the embedder warm now. A different fingerprint leaves the dense tier absent until
            // the rebuild lands. Loaded before the gate: no write can come in between (the exclusive section).
            const rebound = await loadInSlices(await serializeInSlices(live.index!, budget), embedder, budget);
            await gate.write(async () => {
                takeTerms(rebound, live.index);
                live.index = rebound;
                live.bound = embedder?.fingerprint;
            });
            if (embedder && neverCoded(rebound)) live.unembedded = true;
        }
        const index = live.index!;
        const needed = this.lacking(!!embedder);
        if (embedder && !needed && live.churn > index.size() * COMPACT_CHURN) {
            await gate.write(() => compactInSlices(index, budget));
            live.churn = 0;
        }
        const saved = await this.persist();
        // Saving may have taken in another app's index: asked again.
        const lacking = this.lacking(!!embedder);
        if (embedder && !lacking && index.size() > 0) await this.rebuild.settled(saved);
        return lacking ? embedder : undefined;
    }

    /** Inside the exclusive section: saves the live index where it may be. Whether the file holds it now. */
    private async persist(): Promise<boolean> {
        const { live, store, provisional } = this.host;
        // Claims a review is still comparing are not knowledge yet: nothing is saved until they are written or dropped.
        if (provisional.size > 0) return false;
        // A stand-in for a file that could not be read is never saved over it; once the file reads, the next use loads it.
        if (await store.readableAgain()) {
            this.host.dropEngine();
            return false;
        }
        try {
            for (let i = 0; i < TAKE_IN_TRIES; i++) {
                const outcome = await store.save(live.index!, live.unembedded, createTimeBudget());
                if (outcome === 'withheld') return false;
                if (outcome === 'saved') {
                    this.unsaved.clear();
                    this.saveFailedAt = undefined;
                    return true;
                }
                await this.takeIn();
            }
            throw new Error(`knowledge index: other apps keep writing the index of ${this.o.rootId}; it is not saved now`);
        } catch (e) {
            this.saveFailedAt = Date.now();
            throw e;
        }
    }

    /** Inside the exclusive section: the file another app has written becomes the live index, with this session's unsaved changes on it. */
    private async takeIn(): Promise<void> {
        const { live, store, records, gate, provisional } = this.host;
        // A review's claims live only in this engine until it writes them.
        if (provisional.size > 0) return;
        const embedder = await this.warmEmbedder();
        const read = await store.reread(embedder, createTimeBudget());
        // Nothing that loads: this session's index may replace it.
        if (read.kind === 'none') return store.follow(read);
        const theirs = read.index;
        const cards = [...this.unsaved.values()].filter((card) => card !== undefined);
        await upsertInSlices(theirs, cards, upsertBudget(this.o.pause).pause);
        theirs.remove([...this.unsaved].filter(([, card]) => !card).map(([id]) => id));
        records.hashes.clear();
        await recordStoredSignatures(records, theirs, upsertBudget(this.o.pause));
        store.follow(read);
        await gate.write(async () => {
            takeTerms(theirs, live.index);
            live.index = theirs;
            live.bound = embedder?.fingerprint;
        });
        await this.loaded(theirs, embedder);
        if (cards.length > 0) this.noteUnembedded(theirs);
        this.begin();
    }
}
