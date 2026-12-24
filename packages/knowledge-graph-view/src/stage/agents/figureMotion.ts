/**
 * Where each agent's figure stands NOW: the ONE position source for everything drawn at an agent. `AgentFigures` steps a
 * walker per agent toward where the crowd puts it (`motion.ts`) and keeps it here; the plates, speech bubbles and ask cards
 * (`AgentPlates`) and the envelopes and sparks (`AgentEffects`) read the same walkers, so nothing sits at the crowd's
 * target while the figure is still walking there. One map per stage (keyed by its `StageBus`), or, where a World shell owns
 * the figures (`WorldFiguresContext`), one map per shell: the shell's stage is remade (a new renderer, so a new bus) when it
 * swaps its empty lot for the project's city or a host remounts its stage, and the figures must walk on, not start over.
 */

import { createContext } from 'react';
import type { Point3, Walker } from '@builderforce/agent-world/stage';

export type FigureWalkers = Map<string, Walker>;

/** The World shell's figure owner: every stage drawn in one shell shares its walkers. No shell ⇒ each stage owns its own. */
export const WorldFiguresContext = createContext<object | null>(null);

const ownerOf = new WeakMap<object, object>();

/** Bind a stage's figures to `owner` (the shell's), or back to the stage itself (null). Idempotent; call it as the stage renders. */
export function shareFigures(stage: object, owner: object | null): void {
    if (owner) ownerOf.set(stage, owner);
    else ownerOf.delete(stage);
}

/** What a stage's figure maps are keyed by: its shell's owner, else the stage. */
const keyOf = (stage: object): object => ownerOf.get(stage) ?? stage;

/** A per-stage map of figures, keyed by the stage's owner (`keyOf`) and created on first read. No stage ⇒ a fresh, unshared map. */
function stageMap<V>(maps: WeakMap<object, Map<string, V>>, stage: object | null | undefined): Map<string, V> {
    if (!stage) return new Map();
    const key = keyOf(stage);
    let map = maps.get(key);
    if (!map) {
        map = new Map();
        maps.set(key, map);
    }
    return map;
}

const byStage = new WeakMap<object, FigureWalkers>();

/** The stage's walkers (created on first read). No stage ⇒ a fresh, unshared map. */
export function figureWalkers(stage: object | null | undefined): FigureWalkers {
    return stageMap(byStage, stage);
}

/**
 * Where each figure that LEFT the stage last stood, so one that comes back walks on from there instead of popping up on its
 * new target. A chat agent leaves the World every time its run ends and joins again with the next one (a follow-up, a
 * continuation), so without this every run started with the figure appearing at the place it then worked at. Bounded: the
 * oldest departure is forgotten first. One map per stage, beside its walkers.
 */
export type DepartedFigures = Map<string, Point3>;

/** How many departed figures' last spots a stage remembers. */
export const DEPARTED_MEMORY = 64;

const departedByStage = new WeakMap<object, DepartedFigures>();

/** The stage's departed figures (created on first read). No stage ⇒ a fresh, unshared map. */
export function departedFigures(stage: object | null | undefined): DepartedFigures {
    return stageMap(departedByStage, stage);
}

/** The walkers of agents no longer `present` stop walking; where each stood is remembered (`departed`) for its return. */
export function retireAbsent(walkers: FigureWalkers, departed: DepartedFigures, present: ReadonlySet<string>): void {
    for (const [id, walker] of walkers) {
        if (present.has(id)) continue;
        walkers.delete(id);
        // Re-inserted, so the newest departure is the last one forgotten.
        departed.delete(id);
        departed.set(id, { x: walker.x, y: walker.y, z: walker.z });
    }
    while (departed.size > DEPARTED_MEMORY) {
        const oldest = departed.keys().next().value;
        if (oldest === undefined) break;
        departed.delete(oldest);
    }
}

/** Where a returning figure starts walking from: where it left (that memory is used up), else undefined (a first arrival). */
export function returningFrom(departed: DepartedFigures, agentId: string): Point3 | undefined {
    const at = departed.get(agentId);
    if (at) departed.delete(agentId);
    return at;
}

/**
 * Where a figure with no walker yet starts: a top-level agent that left walks on from where it left; a sub-agent or a
 * review's crew member keeps its spec'd entrance (`entrance`: at its parent, at the gate, M:3658), never a remembered spot.
 * Sub-agent and crew ids repeat across turns (`child:<run>:child:<n>`, n counted per turn), so a remembered spot would be
 * ANOTHER agent's. Anyone else with no memory starts undefined (on its target).
 */
export function arrivalFrom(agent: { id: string; parentId?: string | undefined; crew?: boolean | undefined }, departed: DepartedFigures,
    entrance: () => Point3 | undefined): Point3 | undefined {
    if (agent.parentId || agent.crew) {
        departed.delete(agent.id);
        return entrance();
    }
    return returningFrom(departed, agent.id) ?? entrance();
}

/** Where an agent's figure is: its walker, else (before its first step) where the crowd puts it. */
export function figureAt(walkers: ReadonlyMap<string, Walker>, agentId: string, target: Point3 | undefined): Point3 | undefined {
    return walkers.get(agentId) ?? target;
}
