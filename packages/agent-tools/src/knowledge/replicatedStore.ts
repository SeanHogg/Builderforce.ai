/**
 * knowledge/replicatedStore.ts — THE store every workspace review uses, linked or not (PRD 41 A7).
 *
 * The local store is the source of truth: every read and every write goes to it, so what the map
 * draws never depends on the server's version, reachability or rate limits. When the root is linked
 * (`replica` given) each write that CHANGED something marks its key in the replica's dirty set
 * (`replicaQueue.ts`), bound to the replica's project; the pump (`replicaPump.ts`) builds one pack from
 * the dirty keys later, off the review's path. An unlinked root passes no replica and the wrapper is
 * the local store.
 *
 * A key is marked only when its content digest differs from what the store held before (a file's hash,
 * a fact's or relation's digest): a re-review that rewrites unchanged rows marks nothing. What the store
 * held before is read once, lazily (`knownHashes` for the files, the local rows for facts and relations).
 * Marking is synchronous after the first call, and nothing here waits on a save.
 *
 * `readThrough` (the "Use the server's copy" seed) is a read-only hint, not a second import path:
 * before the review extracts changed files, `preloadExtracted` asks the server's bulk route for their
 * content hashes and seeds the LOCAL extracted cache with the hits, so unchanged-on-the-server files
 * cost no extraction; once, it also copies the root's human-authored facts (Add-fact notes) into the
 * local store. Seeded entries are not queued (the server already has them). If the server cannot be
 * reached the seed stops at the first failure and the review extracts as usual.
 */

import { canonicalJson, type Extracted, type KnowledgeStore, type NodeRef, type Scope, type StoredFact, type StoredRelation } from '@seanhogg/builderforce-memory/knowledge';
import { factDigest, relationDigest } from '@seanhogg/builderforce-memory/knowledge/pack';
import { sourcePathIn } from './rootId.js';
import { factKey, fileKey, relationKey, type ReplicaQueue } from './replicaQueue.js';
import { createTimeBudget, type TimeBudget } from './timeBudgetedYield.js';

/** Whether two extract bodies serialise identically (same entries, same key order): a fast, conservative "unchanged" test. */
export function sameBody(a: unknown, b: unknown): boolean {
    if (a === b) return true;
    if (Array.isArray(a) && Array.isArray(b)) {
        if (a.length !== b.length) return false;
        for (let i = 0; i < a.length; i++) {
            if (a[i] !== b[i] && JSON.stringify([a[i]]) !== JSON.stringify([b[i]])) return false;
        }
        return true;
    }
    return JSON.stringify(a) === JSON.stringify(b);
}

/** Only a new or changed source can become current at this hash. Old siblings may already belong to a newer hash. */
function* changedExtracts(before: readonly Extracted[], after: readonly Extracted[]): Generator<Extracted> {
    let priorByRef: Map<NodeRef, Extracted> | undefined;
    for (let i = 0; i < after.length; i++) {
        const entry = after[i]!;
        if (entry === before[i]) continue;
        priorByRef ??= new Map(before.map(previous => [previous.sourceRef, previous]));
        const previous = priorByRef.get(entry.sourceRef);
        if (!previous || (previous !== entry && canonicalJson(previous) !== canonicalJson(entry))) yield entry;
    }
}

/** The server's copy, read-only (a client store satisfies the first two). */
export interface ReadThrough {
    preloadExtracted?(hashes: readonly string[]): Promise<void>;
    getExtracted?(hash: string): Promise<Extracted[] | undefined>;
    /** The root's human-authored facts and relations (Add-fact notes), which no file can re-derive. */
    humanKnowledge?(): Promise<{ facts: StoredFact[]; relations: StoredRelation[] }>;
}

/** The linked project's replica. */
export interface ReplicaTarget {
    /** The project the queue is bound to; a queue filled for another project is discarded. */
    projectId?: number;
    readThrough?: ReadThrough;
}

export interface ReplicatedStoreArgs {
    local: KnowledgeStore;
    /** Present when the root is linked: its changes mark the replica's dirty set. */
    replica?: ReplicaTarget;
    queue: ReplicaQueue;
    /** The root (needed to seed its human facts). */
    rootId?: string;
    /** Told after keys were marked (a host may start its pump when no review is running). */
    onQueued?(): void;
    /** `sourceRef` → content hash as of the last local review: what an unchanged file is compared with. Read once, lazily. */
    knownHashes?(): Promise<ReadonlyMap<string, string>>;
    onError?(error: unknown): void;
    /** The time budget of the seed's per-hash loops. Default: a fresh `createTimeBudget()` per seed. Tests inject one. */
    budget?: TimeBudget;
}

export function replicatedKnowledgeStore(args: ReplicatedStoreArgs): KnowledgeStore {
    const { local, replica, queue } = args;
    let bound: Promise<unknown> | undefined;
    let isBound = false;
    /** Marks keys for the replica; never throws. Synchronous once the queue is bound to the project. */
    const mark = async (keys: readonly string[]): Promise<void> => {
        if (!replica || keys.length === 0) return;
        try {
            if (!isBound) {
                if (replica.projectId !== undefined) await (bound ??= queue.adopt(replica.projectId));
                isBound = true;
            }
            queue.markDirty(keys);
            args.onQueued?.();
        } catch (error) {
            args.onError?.(error);
        }
    };

    // What the store held before this session's writes — loaded once, then kept current.
    let hashes: Map<string, string> | undefined;
    let rowDigests: Map<string, string> | undefined;
    const knownHashes = async (): Promise<Map<string, string>> => {
        if (!hashes) {
            try { hashes = new Map((await args.knownHashes?.()) ?? []); } catch (error) { args.onError?.(error); hashes = new Map(); }
        }
        return hashes;
    };
    const knownRows = async (): Promise<Map<string, string>> => {
        if (!rowDigests) {
            rowDigests = new Map();
            try {
                if (args.rootId) {
                    for (const f of await local.facts({ rootId: args.rootId })) rowDigests.set(factKey(f.key), factDigest(f));
                    for (const r of await local.relations({ rootId: args.rootId })) rowDigests.set(relationKey(r), relationDigest(r));
                }
            } catch (error) { args.onError?.(error); }
        }
        return rowDigests;
    };
    /** Marks the file when its hash differs from the one held before ('' = removed). */
    const fileChanged = async (ref: string, rootId: string | undefined, hash: string): Promise<string[]> => {
        if (!replica) return [];
        const known = await knownHashes();
        if (known.get(ref) === hash) return [];
        if (hash) known.set(ref, hash); else known.delete(ref);
        return [fileKey(sourcePathIn(ref, rootId ?? ''), hash)];
    };

    /** File keys staled but not yet given their output: the ones a pump may have held back. */
    const staled = new Set<string>();
    let humanSeeded = false;
    /** Seeds the local cache from the server for hashes the local store lacks. Never throws. */
    const seed = async (hashes: readonly string[]): Promise<void> => {
        const through = replica?.readThrough;
        if (!through) return;
        try {
            if (!humanSeeded && through.humanKnowledge && args.rootId) {
                humanSeeded = true;
                const human = await through.humanKnowledge();
                if (human.facts.length + human.relations.length > 0) {
                    const scope = (await local.scopes()).find((s) => s.rootId === args.rootId) ?? { rootId: args.rootId, title: args.rootId, packs: [] };
                    await local.write({ scope, facts: human.facts, relations: human.relations });
                }
            }
            if (!through.getExtracted || !local.putExtracted || !local.getExtracted) return;
            // Each await below may resolve as a microtask, so without a yield thousands of hashes were ONE macrotask of the
            // host (DEFER-G023): once a slice of work has used its budget, the event loop is handed back. `due()` is one clock
            // read per hash; a promise is awaited only when a yield is due.
            const budget = args.budget ?? createTimeBudget();
            const missing: string[] = [];
            for (const h of new Set(hashes)) {
                if (!(await local.getExtracted(h))) missing.push(h);
                if (budget.due()) await budget.pause();
            }
            if (missing.length === 0) return;
            await through.preloadExtracted?.(missing);
            for (const h of missing) {
                const hit = await through.getExtracted(h);
                if (hit) await local.putExtracted(h, hit); // an explicit [] (nothing extracted) is kept distinct from absent
                if (budget.due()) await budget.pause();
            }
        } catch (error) {
            args.onError?.(error); // offline or rate-limited: the review extracts what it still lacks
        }
    };

    const store: KnowledgeStore = {
        scopes: () => local.scopes(),
        facts: (scope: Scope) => local.facts(scope),
        relations: (scope: Scope) => local.relations(scope),
        async write(batch) {
            // What the store held BEFORE this write is read first: read after it, every row would look unchanged.
            const known = replica ? await knownRows() : undefined;
            await local.write(batch);
            if (!known) return;
            const keys: string[] = [];
            for (const f of batch.facts) {
                const k = factKey(f.key), d = factDigest(f);
                if (known.get(k) !== d) { known.set(k, d); keys.push(k); }
            }
            for (const r of batch.relations) {
                const k = relationKey(r), d = relationDigest(r);
                if (known.get(k) !== d) { known.set(k, d); keys.push(k); }
            }
            await mark(keys);
        },
        async markStale(scope, sourceRef: NodeRef, currentHash) {
            await local.markStale(scope, sourceRef, currentHash);
            const keys = await fileChanged(sourceRef, scope.rootId, currentHash);
            // Remember only a file staled with no output yet (a live edit): its output is still to come.
            if (keys.length > 0 && currentHash !== '' && (await local.getExtracted?.(currentHash)) === undefined) for (const k of keys) staled.add(k);
            await mark(keys);
        },
        async preloadExtracted(hashes) {
            await seed(hashes);
            await local.preloadExtracted?.(hashes);
        },
        async batched<T>(work: (flush: () => Promise<void>) => Promise<T>): Promise<T> {
            // The dirty set is made durable BEFORE the local store: a crash can leave it ahead of the
            // snapshot (a harmless re-send), never the snapshot ahead of it (a lost send).
            const run = async (flush: () => Promise<void>): Promise<T> => {
                try {
                    return await work(async () => { await queue.flush(); await flush(); });
                } finally {
                    await queue.flush(); // a save only when a key changed
                }
            };
            return local.batched ? local.batched(run) : run(async () => undefined);
        },
    };
    // The retire-on-listing pair is the local store's: what the store holds keys for, and forgetting it. The platform's rows for a retired
    // path go through `markStale` (above), which marks the file key for the replica's delete.
    if (local.sourcePaths) store.sourcePaths = (scope) => local.sourcePaths!(scope);
    if (local.dropSources) store.dropSources = (scope, paths) => local.dropSources!(scope, paths);
    if (local.getExtracted) store.getExtracted = (hash) => local.getExtracted!(hash);
    // The re-check channel is the local store's: the pump asks, the next review answers (no replica traffic of its own).
    if (local.markRecheck) store.markRecheck = (hashes) => local.markRecheck!(hashes);
    if (local.recheckHashes) store.recheckHashes = () => local.recheckHashes!();
    if (local.clearRecheck) store.clearRecheck = (hashes) => local.clearRecheck!(hashes);
    if (local.hasRecheck) store.hasRecheck = (hash) => local.hasRecheck!(hash);
    if (local.putExtracted) {
        store.putExtracted = async (hash, extracted) => {
            // What this hash held before: a body that was `[]` (nothing extracted) now gets an entry, which replaces
            // the project's entry-less marker. The file's hash is unchanged, so nothing else would send it.
            const before = await local.getExtracted?.(hash);
            if (!before || !sameBody(before, extracted)) {
                await local.putExtracted!(hash, extracted);
                if (replica) {
                    const keys: string[] = [];
                    for (const e of before?.length ? changedExtracts(before, extracted) : extracted) {
                        keys.push(...(await fileChanged(e.sourceRef, args.rootId, hash)));
                        if (before?.length === 0) keys.push(fileKey(sourcePathIn(e.sourceRef, args.rootId ?? ''), hash));
                    }
                    await mark(keys);
                }
            }
            // A file staled before its output was stored (a live edit) may already have been held back by a pump that ran in between: the same
            // hash is not a change, so nothing re-kicked it. Kick the pump when this output is one that was waited for. Debounced by the host.
            const waited = staled.size > 0 && extracted.some((e) => staled.delete(fileKey(sourcePathIn(e.sourceRef, args.rootId ?? ''), hash)))
                || (await local.hasRecheck?.(hash)) === true; // an answer of [] (nothing extracted) is as much an answer as a body
            if (waited) args.onQueued?.();
        };
    }
    return store;
}
