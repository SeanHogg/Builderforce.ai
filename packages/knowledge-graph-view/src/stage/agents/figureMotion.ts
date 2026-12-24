/**
 * Where each agent's figure stands NOW: the ONE position source for everything drawn at an agent. `AgentFigures` steps a
 * walker per agent toward where the crowd puts it (`motion.ts`) and keeps it here; the plates, speech bubbles and ask cards
 * (`AgentPlates`) and the envelopes and sparks (`AgentEffects`) read the same walkers, so nothing sits at the crowd's
 * target while the figure is still walking there. One map per stage (keyed by its `StageBus`).
 */

import type { Point3, Walker } from '@builderforce/agent-world/stage';

export type FigureWalkers = Map<string, Walker>;

const byStage = new WeakMap<object, FigureWalkers>();

/** The stage's walkers (created on first read). No stage ⇒ a fresh, unshared map. */
export function figureWalkers(stage: object | null | undefined): FigureWalkers {
    if (!stage) return new Map();
    let walkers = byStage.get(stage);
    if (!walkers) {
        walkers = new Map();
        byStage.set(stage, walkers);
    }
    return walkers;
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
    if (!stage) return new Map();
    let departed = departedByStage.get(stage);
    if (!departed) {
        departed = new Map();
        departedByStage.set(stage, departed);
    }
    return departed;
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

/** Where an agent's figure is: its walker, else (before its first step) where the crowd puts it. */
export function figureAt(walkers: ReadonlyMap<string, Walker>, agentId: string, target: Point3 | undefined): Point3 | undefined {
    return walkers.get(agentId) ?? target;
}
