/**
 * THE SYSTEMS ON THE GROUND: a System is every object that can be reached from one of them along connections, whichever way each
 * connection points. An object with no connection is independent. It is worked out from the objects and their connections alone and
 * never stored, so it can never disagree with what the ground shows. Pure.
 */
import { UnionFind } from '@builderforce/code/duplicates';
import type { AgentWorldRow } from '../agentWorldTypes';
import type { WorldObjectEdge } from '../worldEditing';

/** Two objects or more, connected. */
export interface WorldSystem {
    /** Its first object's id, in the order the objects stand. It names the System while that object is in it. */
    id: string;
    ids: readonly string[];
}

export interface WorldSystems {
    /** In the order of their first objects. */
    systems: readonly WorldSystem[];
    /** The objects with no connection to another one. */
    independent: readonly string[];
    /** The System an object is in; absent for an independent object. */
    of: ReadonlyMap<string, WorldSystem>;
}

/** Groups objects by their connections, in one pass over each. A connection to something that is not among the objects joins nothing. */
export function groupSystems(ids: readonly string[], edges: readonly Pick<WorldObjectEdge, 'from' | 'to'>[]): WorldSystems {
    const index = new Map(ids.map((id, at) => [id, at]));
    const sets = new UnionFind(ids.length);
    for (const { from, to } of edges) {
        const a = index.get(from), b = index.get(to);
        if (a !== undefined && b !== undefined) sets.union(a, b);
    }
    // The root of a set is its lowest index, so the sets come out in the order of their first objects.
    const members = new Map<number, string[]>();
    ids.forEach((id, at) => {
        const root = sets.find(at), group = members.get(root);
        if (group) group.push(id); else members.set(root, [id]);
    });
    const systems: WorldSystem[] = [], independent: string[] = [], of = new Map<string, WorldSystem>();
    for (const group of members.values()) {
        if (group.length === 1) { independent.push(group[0]!); continue; }
        const system: WorldSystem = { id: group[0]!, ids: group };
        systems.push(system);
        for (const id of group) of.set(id, system);
    }
    return { systems, independent, of };
}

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

/** Every object that goes with these ones: each one's whole System, or the object itself when it is independent. */
export function wholeSystems(ids: readonly string[], { of }: WorldSystems): string[] {
    return [...new Set(ids.flatMap((id) => of.get(id)?.ids ?? [id]))];
}
