/**
 * What the host index records of a graph beside the engine (`hostIndex.ts`): each card's signature (its text hash and keys,
 * to count churn: only a card that really changed counts), each node's hit meta (kind, label, a short text excerpt)
 * and the graph's edges (for one-hop recall expansion). The maps are the host index's own fields; these functions are its
 * graph write and the bookkeeping around it. {@link recordCards} and {@link forgetRecords} run inside its exclusive section
 * behind the read gate; {@link recordStoredSignatures} runs during the load, before the host's `ready()` resolves.
 */

import {
    canonicalIndexKeys, fileRefOf, pathOfRef, sha256Hex,
    type CooperativeBudget, type GraphNeighbours, type IndexDoc, type IndexHit, type KnowledgeGraph, type NodeRef,
} from '@seanhogg/builderforce-memory/knowledge';
import type { HitMeta, RecalledHit } from './contract.js';
import type { LoadedIndex } from './persistence.js';

/**
 * Characters of a card's text the host retains per node in `meta`. The renderer clips to
 * `HIT_EXCERPT_CHARS` (140) anyway and the full text stays in the engine, so keeping more
 * here is dead weight that scales per node — the dominant per-node host retention (#6350).
 */
export const META_TEXT_EXCERPT = 256;

export type Edge = { id: string; kind: string; weight: number };

/** The host index's records of the graph (its own maps, passed by reference). */
export interface GraphRecords {
    /** Card id → {@link cardSignature} of what was last written. */
    readonly hashes: Map<string, string>;
    readonly meta: Map<string, HitMeta>;
    readonly adjacency: Map<string, Edge[]>;
}

const clamp01 = (n: number): number => (n > 1 ? 1 : n > 0 ? n : 0);

/** The records' edges as the engine's recall expansion asks for them. */
function graphNeighbours(records: GraphRecords): GraphNeighbours {
    return {
        neighbours: (id, edgeKinds) => {
            const all = records.adjacency.get(id) ?? [];
            return edgeKinds ? all.filter((e) => edgeKinds.includes(e.kind)) : all;
        },
    };
}

/** `found` and what the graph's edges reach from it, at most `limit`, each with what the host records of its node. */
export function recalledHits(records: GraphRecords, index: LoadedIndex, found: IndexHit[], hops: 1 | 2, limit: number): RecalledHit[] {
    const own = new Set(found.map((h) => h.id));
    return index.expand(found, graphNeighbours(records), { hops }).slice(0, limit).map((h) => {
        const path = pathOfRef(h.id);
        const meta = records.meta.get(h.id);
        return { ...h, ...(path ? { path } : {}), ...(meta ? { meta } : {}), ...(own.has(h.id) ? {} : { expanded: true }) };
    });
}

function link(records: GraphRecords, from: string, edge: Edge): void {
    const list = records.adjacency.get(from) ?? [];
    if (!list.some((e) => e.id === edge.id && e.kind === edge.kind)) list.push(edge);
    records.adjacency.set(from, list);
}

/**
 * What the engine holds of a card and the digest covers: its text hash, and its keys in the engine's canonical form
 * (`canonicalIndexKeys`) when it has any — the engine replaces a card's keys even when its text hash is unchanged. A short
 * hash of the keys, so the record stays small per node (#6350). The same form for a card about to be written
 * ({@link cardSignature}) and for one the engine already holds ({@link recordStoredSignatures}).
 */
function signatureOf(hash: string, canonicalKeys: readonly string[]): string {
    return canonicalKeys.length === 0 ? hash : `${hash}#${sha256Hex(canonicalKeys.join('\n')).slice(0, 16)}`;
}

/** The signature of a card about to be written. */
export function cardSignature(c: IndexDoc): string {
    return signatureOf(c.hash!, canonicalIndexKeys(c.keys));
}

/**
 * Records the signature of every card `engine` holds (`entry`: its stored hash and canonical keys) — a stored index just
 * loaded from disk, which this session never wrote — so the first commit after a load compares against what is there.
 */
export async function recordStoredSignatures(records: GraphRecords, engine: Pick<LoadedIndex, 'ids' | 'entry'>, budget: CooperativeBudget): Promise<void> {
    // Cooperatively, through the same budget the upserts yield by: a large stored index must not hold the host's thread.
    for (const id of engine.ids()) {
        const stored = engine.entry(id);
        if (stored) records.hashes.set(id, signatureOf(stored.hash, stored.keys));
        if (budget.due()) await budget.pause();
    }
}

/**
 * What the host records of `g`'s cards, once the engine holds them (`signatures[i]` is {@link cardSignature} of `cards[i]`).
 * Returns how many cards changed (the churn they add). Synchronous on purpose: the commit (`hostIndexCommit.ts`) calls it
 * only after every engine write of the batch has succeeded, so a failed commit never leaves the records part-written.
 */
export function recordCards(records: GraphRecords, g: KnowledgeGraph, cards: readonly IndexDoc[], signatures: readonly string[]): number {
    let changed = 0;
    cards.forEach((c, i) => {
        const signature = signatures[i]!;
        if (records.hashes.get(c.id) !== signature) changed++;
        records.hashes.set(c.id, signature);
    });
    const textOf = new Map(cards.map((c) => [c.id, c.text] as const));
    for (const n of g.nodes) {
        // The card's full text already lives in the engine (DocEntry.text + the
        // lexical index); the host keeps only the short excerpt the renderer
        // shows (HIT_EXCERPT_CHARS) — retaining the whole card here is dead
        // weight that scales per node (#6350).
        const full = textOf.get(n.ref);
        records.meta.set(n.ref, {
            kind: n.kind, label: n.label,
            ...(n.partition ? { partition: n.partition } : {}),
            ...(full !== undefined ? { text: full.slice(0, META_TEXT_EXCERPT) } : {}),
        });
        records.adjacency.delete(n.ref);
    }
    for (const e of g.edges) {
        const weight = clamp01(e.weight);
        if (weight === 0) continue;
        link(records, e.from, { id: e.to, kind: e.kind, weight });
        link(records, e.to, { id: e.from, kind: e.kind, weight });
    }
    return changed;
}

/**
 * The ids of the files `fileRefs` and of their section cards in `engine`: its own ids by prefix, so the section cards of
 * EVERY session go with their file's, not just the ones this session upserted. A prefix also matches a sibling path
 * (`a.ts` / `a.tsx`): `fileRefOf` keeps only these files'. Every card is stored under its node ref, so an id is one.
 */
export function cardsOfFiles(engine: Pick<LoadedIndex, 'ids'>, fileRefs: readonly string[]): Set<string> {
    const files = new Set(fileRefs);
    const ids = new Set(fileRefs);
    for (const ref of files) for (const id of engine.ids(ref)) if (files.has(fileRefOf(id as NodeRef))) ids.add(id);
    return ids;
}

/** Drops every record (the engine they described was dropped, or is about to be loaded afresh). */
export function clearRecords(records: GraphRecords): void {
    records.hashes.clear();
    records.meta.clear();
    records.adjacency.clear();
}

/** Drops every record of the removed cards. */
export function forgetRecords(records: GraphRecords, ids: readonly string[]): void {
    for (const id of ids) {
        records.hashes.delete(id);
        records.meta.delete(id);
        records.adjacency.delete(id);
    }
}
