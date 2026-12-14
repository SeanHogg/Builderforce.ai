/**
 * Keeps a drill standing when the map is rebuilt under the person. A package station's id is partly
 * community-derived, and communities are recomputed per build, so the SAME files can come back under
 * another id. A package frame therefore remembers the files it was entered with and, when its id is
 * gone, moves to the station that now holds most of them; it is dropped (and named) only when none
 * of its files survive. System and app frames are folder paths and pass through unchanged. Class and function frames key on file / symbol refs, which are stable, so
 * they are checked as before, after the package frame above them is re-anchored. Pure.
 */

import type { KnowledgeGraph } from '@seanhogg/builderforce-memory/knowledge';
import { parseWorldLayerRef, worldFloorFiles, worldLayerRef } from './worldFloor';
import { cmp } from '../../order';
import type { StationModel } from '../stations';
import type { DrillFrame } from './drillView';

/** How many member files a package frame remembers: enough to find its station again, cheap to carry. */
export const ANCHOR_FILES = 32;

export interface ReanchoredDrill {
    /** The same array reference when nothing changed. */
    stack: readonly DrillFrame[];
    /** The name of the level the map no longer has; null when the drill is intact (or re-anchored). */
    notice: string | null;
    /** Package ids that moved, old → new (for state keyed by the id). */
    moved: ReadonlyMap<string, string>;
}

/** The files a package frame is entered with (the first {@link ANCHOR_FILES} of its station). */
export function anchorFilesOf(world: StationModel, stationId: string): string[] {
    return (world.byId.get(stationId)?.refs ?? []).slice(0, ANCHOR_FILES);
}

/** How many of `files` each station of `world` holds. */
function holdings(world: StationModel, files: readonly string[]): Map<string, number> {
    const counts = new Map<string, number>();
    for (const f of files) {
        const id = world.stationOf.get(f);
        if (id !== undefined && world.byId.has(id)) counts.set(id, (counts.get(id) ?? 0) + 1);
    }
    return counts;
}

/** The station holding most of the counted files (ties: the lowest id); null when none is on the map. */
function mostHeld(counts: ReadonlyMap<string, number>): string | null {
    let best: string | null = null;
    for (const [id, n] of counts) {
        if (best === null || n > counts.get(best)! || (n === counts.get(best)! && cmp(id, best) < 0)) best = id;
    }
    return best;
}

export function reanchorDrill(stack: readonly DrillFrame[], world: StationModel, hasNode: (ref: string) => boolean, graph?: KnowledgeGraph): ReanchoredDrill {
    const next: DrillFrame[] = [];
    const moved = new Map<string, string>();
    let changed = false;
    for (const frame of stack) {
        let kept = frame;
        if (frame.level === 'package') {
            // An id that survives is no proof the station is the same one: community ids are renumbered per build and usually
            // come back holding other files. So the frame follows its files whenever another station holds more of them
            // than its own id does (an id that is gone holds none).
            const counts = holdings(world, frame.files ?? []);
            const exists = world.byId.has(frame.ref);
            const to = (frame.files?.length ?? 0) > 0 ? mostHeld(counts) : null;
            // Nothing of it is on the map any more (its id gone, or kept by a station holding none of its files): it is left, and said so.
            if (to === null && (!exists || (frame.files?.length ?? 0) > 0)) return { stack: next, notice: frame.name, moved };
            if (to !== null && to !== frame.ref && (!exists || (counts.get(to) ?? 0) > (counts.get(frame.ref) ?? 0))) {
                kept = { ...frame, ref: to, name: world.byId.get(to)?.name ?? frame.name, files: anchorFilesOf(world, to) };
                moved.set(frame.ref, to);
                changed = true;
            }
        } else if (frame.level === 'layer') {
            const floor = parseWorldLayerRef(frame.ref);
            const building = next.at(-1);
            if (!floor || building?.level !== 'package') return { stack: next, notice: frame.name, moved };
            const files = graph ? worldFloorFiles(graph, world, building.ref, floor.layerId)
                : frame.files?.filter((ref) => world.stationOf.get(ref) === building.ref) ?? [];
            if (!files.length) return { stack: next, notice: frame.name, moved };
            if (floor.buildingId !== building.ref || files.length !== frame.files?.length || files.some((ref, i) => ref !== frame.files?.[i])) {
                kept = { ...frame, ref: worldLayerRef(building.ref, floor.layerId), files };
                changed = true;
            }
        } else if (frame.level === 'system' || frame.level === 'app') {
            // A system or an app is a folder: its ref is a stable path, so a rebuilt map keeps it as it is.
        } else if (frame.level === 'class' ? !world.stationOf.has(frame.ref) : !hasNode(frame.ref)) {
            return { stack: next, notice: frame.name, moved };
        }
        next.push(kept);
    }
    return { stack: changed ? next : stack, notice: null, moved };
}
