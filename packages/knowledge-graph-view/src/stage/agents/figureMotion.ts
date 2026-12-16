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

/** Where an agent's figure is: its walker, else (before its first step) where the crowd puts it. */
export function figureAt(walkers: ReadonlyMap<string, Walker>, agentId: string, target: Point3 | undefined): Point3 | undefined {
    return walkers.get(agentId) ?? target;
}
