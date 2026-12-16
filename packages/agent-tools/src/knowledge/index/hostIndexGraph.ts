/**
 * What the host index records of a graph beside the engine (`hostIndex.ts`): each card's hash (to count churn), each node's
 * hit meta (kind, label, a short text excerpt) and the graph's edges (for one-hop recall expansion). The maps are the host
 * index's own fields; these functions are its graph write and the bookkeeping around it, run inside its exclusive section
 * behind the read gate.
 */

import type { GraphNeighbours, KnowledgeGraph } from '@seanhogg/builderforce-memory/knowledge';
import type { HitMeta } from './contract.js';
import { buildCards, upsertBudget, upsertInSlices } from './cooperativeUpsert.js';

/**
 * Characters of a card's text the host retains per node in `meta`. The renderer clips to
 * `HIT_EXCERPT_CHARS` (140) anyway and the full text stays in the engine, so keeping more
 * here is dead weight that scales per node — the dominant per-node host retention (#6350).
 */
export const META_TEXT_EXCERPT = 256;

export type Edge = { id: string; kind: string; weight: number };

/** The host index's records of the graph (its own maps, passed by reference). */
export interface GraphRecords {
    readonly hashes: Map<string, string>;
    readonly meta: Map<string, HitMeta>;
    readonly adjacency: Map<string, Edge[]>;
}

const clamp01 = (n: number): number => (n > 1 ? 1 : n > 0 ? n : 0);

/** The records' edges as the engine's recall expansion asks for them. */
export function graphNeighbours(records: GraphRecords): GraphNeighbours {
    return {
        neighbours: (id, edgeKinds) => {
            const all = records.adjacency.get(id) ?? [];
            return edgeKinds ? all.filter((e) => edgeKinds.includes(e.kind)) : all;
        },
    };
}

function link(records: GraphRecords, from: string, edge: Edge): void {
    const list = records.adjacency.get(from) ?? [];
    if (!list.some((e) => e.id === edge.id && e.kind === edge.kind)) list.push(edge);
    records.adjacency.set(from, list);
}

/**
 * The graph's cards into `engine`, slice by slice, then what the host records of them. Returns how many cards changed (the
 * churn they add). `pause` is the host's injected yield, if any (`upsertBudget`).
 */
export async function writeGraph(
    records: GraphRecords,
    engine: Parameters<typeof upsertInSlices>[0],
    g: KnowledgeGraph,
    extraKeys: ReadonlyMap<string, readonly string[]> | undefined,
    pause: (() => Promise<void>) | undefined,
): Promise<number> {
    const budget = upsertBudget(pause);
    const cards = await buildCards(g, extraKeys, budget);
    await upsertInSlices(engine, cards, budget.pause);
    // Only now that every slice is in: a failure part-way leaves the hashes claiming nothing the engine lacks.
    let changed = 0;
    for (const c of cards) {
        if (records.hashes.get(c.id) !== c.hash) changed++;
        records.hashes.set(c.id, c.hash!);
    }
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

/** Drops every record of the removed cards. */
export function forgetRecords(records: GraphRecords, ids: readonly string[]): void {
    for (const id of ids) {
        records.hashes.delete(id);
        records.meta.delete(id);
        records.adjacency.delete(id);
    }
}
