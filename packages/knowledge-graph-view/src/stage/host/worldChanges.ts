/**
 * The code city's live numbers, from the sources the view already holds: the Changes port's set (`ChangesPanelContext`, the
 * same set the Changes sheet, the chip and the construction layer read) and the workforce on the stage
 * (`WorldActivityContext`, the agents the crowd draws). Nothing here is a second change source.
 *
 * - The placement reads each file's line counts (`PlacementReq.changes`): a building's caption sums its files' (`orders +12 −3`).
 * - The elevator reads the same counts and who stands at each file (`ElevatorActivity`): each floor's `±N` and its agent dots.
 *
 * Both are keyed by the graph ref of the file (`src:<root>::<path>`), the id a building's rooms carry.
 */

import { useContext, useMemo } from 'react';
import { fileRefOf, type NodeRef } from '@seanhogg/builderforce-memory/knowledge';
import type { WorldChanges } from '@builderforce/agent-world/placement';
import { visibleAgents, type LayerAgent } from '@builderforce/agent-world/stage';
import type { WorldFileChange } from '../../compute/tasks/placement/request';
import { pathOf } from '../../graphModel';
import { changeRef } from '../../surface/changes/changeModel';
import { ChangesPanelContext } from '../../surface/changes/changesContext';
import type { WorkingChange } from '../../surface/changes/types';
import { WorldActivityContext } from '../../viewSpec/worldActivity';
import { figureTone } from '../agents/figureColours';
import type { ElevatorActivity, ElevatorAgent } from './WorldElevator';

/**
 * The graph ref of the file a host names: a `src:` ref as its file's ref (a symbol's ref names its file), a path relative
 * to the loaded root as that root's ref. Null for a path with no root to read it against.
 */
export function fileRefIn(rootId: string | null, file: string): string | null {
    if (pathOf(file) !== undefined) return fileRefOf(file as NodeRef);
    return rootId ? changeRef(rootId, file) : null;
}

/**
 * Each changed file's line counts, sorted by ref (the same set is the same placement key). A file the host gave no counts
 * for (the cloud's recorded writes) is left out: no caption ever reads `+0 −0` for a count nobody knows.
 */
export function worldChangeCounts(rootId: string | null, files: readonly WorkingChange[] | undefined): WorldFileChange[] {
    const out: WorldFileChange[] = [];
    for (const file of files ?? []) {
        if (file.added === undefined && file.removed === undefined) continue;
        const ref = fileRefIn(rootId, file.path);
        if (ref) out.push([ref, Math.max(0, file.added ?? 0), Math.max(0, file.removed ?? 0)]);
    }
    return out.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
}

/** Who stands at each file (an agent's `focus`, where the crowd draws it), each as one elevator dot in its figure's colour. */
export function agentsByFile(rootId: string | null, agents: readonly Pick<LayerAgent, 'id' | 'role' | 'name' | 'focus' | 'agentRef' | 'area'>[]): Map<string, ElevatorAgent[]> {
    const out = new Map<string, ElevatorAgent[]>();
    for (const agent of agents) {
        const ref = agent.focus ? fileRefIn(rootId, agent.focus) : null;
        if (!ref) continue;
        const dot: ElevatorAgent = { id: agent.id, label: agent.name ?? agent.role, tone: figureTone(agent) };
        const list = out.get(ref);
        if (list) list.push(dot); else out.set(ref, [dot]);
    }
    return out;
}

/** The elevator's live part, from the counts and the agents; undefined when there is neither (the elevator then shows none). */
export function elevatorActivityOf(counts: readonly WorldFileChange[], agents: ReadonlyMap<string, readonly ElevatorAgent[]>): ElevatorActivity | undefined {
    if (!counts.length && !agents.size) return undefined;
    const changes = new Map<string, WorldChanges>(counts.map(([ref, add, del]) => [ref, { add, del }]));
    return { ...(changes.size ? { changes } : {}), ...(agents.size ? { agents } : {}) };
}

export interface WorldChangesFeed {
    /** The placement's `changes`: undefined with none, so a view with no counts keeps its key. */
    counts: readonly WorldFileChange[] | undefined;
    elevator: ElevatorActivity | undefined;
}

/** The stage host's one read of the change set and the workforce for the code city (placement captions and the elevator). */
export function useWorldChanges(): WorldChangesFeed {
    const changes = useContext(ChangesPanelContext);
    const activity = useContext(WorldActivityContext);
    const rootId = changes?.rootId ?? null;
    const files = changes?.set?.files;
    const counts = useMemo(() => worldChangeCounts(rootId, files), [rootId, files]);
    const agents = useMemo(() => agentsByFile(rootId, activity ? visibleAgents(activity.agents, activity.hiddenChats) : []), [rootId, activity]);
    return useMemo(() => ({ counts: counts.length ? counts : undefined, elevator: elevatorActivityOf(counts, agents) }), [counts, agents]);
}
