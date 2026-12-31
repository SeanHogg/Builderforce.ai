/**
 * The host index's graph upsert, cooperatively (DEFER-G023): building every card and writing them all to the engine in one
 * synchronous block held the extension host for 110-310 ms on a 2,000-file graph. Both halves now hand the event loop back
 * through the ONE time-budgeted yield (`createTimeBudgetedYield`, `../timeBudgetedYield.ts`); the cards, the engine's rows and so
 * the digest and every search are the same as `toCards(g)` followed by one `upsert(cards)`.
 */

import { toCardsCooperative, type CooperativeBudget, type IndexDoc, type KnowledgeGraph } from '@seanhogg/builderforce-memory/knowledge';
import { createTimeBudget, type TimeBudgetedYieldOptions } from '../timeBudgetedYield.js';

/** Cards written to the engine between two looks at the time budget. */
export const UPSERT_SLICE = 256;

/** An upsert's budget. `timed`: `due()` reads a clock; false for an injected bare pause, asked only after every card and between slices. */
export interface UpsertBudget extends CooperativeBudget {
    readonly timed: boolean;
}

/** What paces an upsert: a budget already running (one index's commits share one), an injected bare pause, or neither (a fresh budget). */
export type UpsertPacing = UpsertBudget | (() => Promise<void>) | undefined;

/**
 * The budget of `pacing`. Production: the time-budgeted slice itself, whose `due()` is one clock read — the card build awaits
 * only when a slice is spent, never once per card. An injected bare `pause` (tests) has no clock: it is asked after every card.
 * `clock` lets a test drive the production budget without real time. A running budget is returned as it is: steps that follow
 * each other in microtasks must share one, because a fresh slice per step forgets the work done since the last real turn.
 */
export function upsertBudget(pacing?: UpsertPacing, clock?: TimeBudgetedYieldOptions): UpsertBudget {
    if (typeof pacing === 'object') return pacing;
    return pacing ? { due: () => true, pause: pacing, timed: false } : { ...createTimeBudget(clock), timed: true };
}

/** A turn of the event loop when the running slice is spent, at the steps an injected bare pause is not asked for. */
export async function yieldIfSpent(budget: UpsertBudget): Promise<void> {
    if (budget.timed && budget.due()) await budget.pause();
}

/** `toCards(g)` with each card's extra exact keys (the code pack's exported symbols) merged in, yielding when the budget is due. */
export async function buildCards(
    g: KnowledgeGraph,
    extraKeys: ReadonlyMap<string, readonly string[]> | undefined,
    budget: CooperativeBudget,
): Promise<IndexDoc[]> {
    // No signal is passed, so memory returns null only if that contract broke: say so rather than index nothing.
    const cards = await toCardsCooperative(g, budget);
    if (!cards) throw new Error('knowledge index: toCardsCooperative returned no cards without an abort signal');
    return cards.map((c) => {
        const extra = extraKeys?.get(c.id);
        return extra?.length ? { ...c, keys: [...new Set([...(c.keys ?? []), ...extra])] } : c;
    });
}

/** `engine.upsert(cards)` in slices of {@link UPSERT_SLICE}, yielding between slices. An engine failure propagates as it is. */
export async function upsertInSlices(
    engine: { upsert(docs: IndexDoc[]): Promise<void> },
    cards: readonly IndexDoc[],
    pause: () => Promise<void>,
): Promise<void> {
    for (let i = 0; i < cards.length; i += UPSERT_SLICE) {
        if (i > 0) await pause();
        await engine.upsert(cards.slice(i, i + UPSERT_SLICE));
    }
}
