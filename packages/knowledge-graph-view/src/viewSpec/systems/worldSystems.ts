/**
 * THE SYSTEMS ON THE GROUND, worked out from the placed objects and their connections alone, so they can never disagree with what the
 * ground shows. What a System is and what it is called is the contract's rule (`systemNames.ts`), which the board and the server read too.
 */
import { groupSystems, systemNameIn, type SystemName, type WorldSystems } from '@builderforce/creation-canvas-contract';
import type { AgentWorldRow } from '../agentWorldTypes';
import type { WorldObjectEdge } from '../worldEditing';

export { groupSystems, type SystemName, type WorldSystem, type WorldSystems } from '@builderforce/creation-canvas-contract';

const KNOWN = new WeakMap<readonly AgentWorldRow[], WeakMap<readonly WorldObjectEdge[], WorldSystems>>();

/** The Systems of a World's placed objects. Every reader of the same places and connections shares one answer. */
export function systemsOf(places: readonly AgentWorldRow[], edges: readonly WorldObjectEdge[]): WorldSystems {
    let byEdges = KNOWN.get(places);
    if (!byEdges) { byEdges = new WeakMap(); KNOWN.set(places, byEdges); }
    let systems = byEdges.get(edges);
    if (!systems) {
        systems = groupSystems(places.flatMap((row) => (row.object ? [row.id] : [])), edges);
        byEdges.set(edges, systems);
    }
    return systems;
}

/** What a System on the ground is called: the name on its placed objects (`WorldObjectPlacement.systemName`). */
export function systemNameOf(ids: readonly string[], objects: ReadonlyMap<string, AgentWorldRow>): SystemName {
    return systemNameIn(ids, (id) => objects.get(id)?.object?.systemName);
}

/** Every object that goes with these ones: each one's whole System, or the object itself when it is independent. */
export function wholeSystems(ids: readonly string[], { of }: WorldSystems): string[] {
    return [...new Set(ids.flatMap((id) => of.get(id)?.ids ?? [id]))];
}
