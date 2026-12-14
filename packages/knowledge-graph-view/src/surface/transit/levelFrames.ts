/**
 * The structural levels above a package (system, app) as drill FRAMES. ONE hierarchy, the outline's (`systemsOf`,
 * `modulesOfFiles`): a system or an app is a folder, drawn on the stage as the folder slot `dir:<path>`; its frame is
 * `system:<path>` / `app:<path>` (the ref is the stable folder path, so a rebuilt map never re-anchors it).
 *
 * What a level holds is the placement's own `LevelDescriptor` (computed once, by `levelChildren`, in the compute realm):
 * this file only turns a mark key the person zoomed into (a folder slot, or a station) into the frame to push. The skip rule
 * (a level with exactly one child is not shown, the child is entered instead) reads that same descriptor, in the zoom. Pure.
 */

import type { KnowledgeGraph } from '@seanhogg/builderforce-memory/knowledge';
import { worldDistrictId } from './worldFloor';
import { weakMemo } from '../../memo';
import { dirKey } from '../../compute/tasks/markSet';
import { tailOf } from '../outlineGraph';
import type { LevelDescriptor } from '../../stage/types';
import type { ArchitectureGroup } from '../codeHierarchy';
import type { DepthCrumb } from '../DepthTrail';
import type { StationModel } from '../stations';
import { modulesOfFiles, systemName, systemsOf } from '../systems';
import type { DrillFrame, DrillLevel } from './drillView';

/** How deep a level is: a frame may only be entered from a shallower one. */
export const LEVEL_RANK: Readonly<Record<DrillLevel | 'world', number>> = { world: 0, system: 1, app: 2, package: 3, layer: 4, class: 5, function: 6 };

/** The levels whose marks are folders and stations, drawn by the level scene (no `DrillView` of their own). */
export const isStructuralLevel = (level: DrillLevel | 'world'): level is 'world' | 'system' | 'app' => LEVEL_RANK[level] < LEVEL_RANK.package;

/** How many frames of `stack` are structural (they are always the first ones). */
export const structuralDepth = (stack: readonly Pick<DrillFrame, 'level'>[]): number => stack.filter((f) => isStructuralLevel(f.level)).length;

const FOLDER = dirKey('');

/** The folder path a slot key names (`dir:<path>`); null for any other key. */
export const folderOfKey = (key: string): string | null => (key.startsWith(FOLDER) ? key.slice(FOLDER.length) : null);

const appPaths = new WeakMap<KnowledgeGraph, ReadonlySet<string>>();
function appsOf(graph: KnowledgeGraph): ReadonlySet<string> {
    const hit = appPaths.get(graph);
    if (hit) return hit;
    const out = new Set(modulesOfFiles(graph).values());
    appPaths.set(graph, out);
    return out;
}

const districtPaths = weakMemo(
    (world: StationModel) => new Set(world.stations.map(worldDistrictId).filter(Boolean)),
    (world) => world,
);

/** The frame of the system or app at folder `path`; null when the folder is neither. A system wins over an app of the same path. */
export function folderFrameOf(graph: KnowledgeGraph, path: string, world?: StationModel): DrillFrame | null {
    const systems = systemsOf(graph);
    if (systems.some((s) => s.path === path)) return { level: 'system', ref: path, name: systemName(systems, path) ?? tailOf(path) };
    if (appsOf(graph).has(path)) return { level: 'app', ref: path, name: tailOf(path) };
    return world && districtPaths(world).has(path) ? { level: 'system', ref: path, name: tailOf(path) } : null;
}

/**
 * The system and app frames above a station, outermost first: where a jump straight to it must stand so "out" climbs one level
 * at a time. A parent holding exactly one child is left out (the skip rule would enter that child again, and "out" never leave).
 */
export function parentFramesOf(graph: KnowledgeGraph, world: StationModel, stationId: string): DrillFrame[] {
    const station = world.byId.get(stationId);
    if (!station) return [];
    const frames: DrillFrame[] = [];
    for (const [level, path] of [['system', station.system], ['app', station.app]] as const) {
        if (!path) continue;
        const children = new Set(world.stations.filter((s) => s[level] === path).map((s) => (level === 'system' ? s.app ?? s.id : s.id)));
        const frame = children.size > 1 ? folderFrameOf(graph, path, world) : null;
        if (frame && LEVEL_RANK[frame.level] > LEVEL_RANK[frames.at(-1)?.level ?? 'world']) frames.push(frame);
    }
    return frames;
}

/** A group with no frame of its own sits below the app and above the package (a layer, an area). */
const groupRank = (id: string): number => (id.startsWith('system:') ? LEVEL_RANK.system : id.startsWith('app:') ? LEVEL_RANK.app : (LEVEL_RANK.app + LEVEL_RANK.package) / 2);

/**
 * The trail's crumbs below the root: the drill's own (`crumbs[i]` is `stack[i]`'s) with the architecture groups the stack does
 * not stand in placed by level. Such a group climbs to the nearest frame above it, the root only when there is none.
 */
export function trailBelowRoot(stack: readonly DrillFrame[], crumbs: readonly DepthCrumb[], groups: readonly ArchitectureGroup[]): (DepthCrumb | (ArchitectureGroup & { depth: number }))[] {
    const stood = new Set(stack.map((f) => `${f.level}:${f.ref}`));
    const structural = structuralDepth(stack);
    const above = [
        ...crumbs.slice(0, structural).map((crumb, i) => ({ rank: LEVEL_RANK[stack[i]!.level], crumb })),
        ...groups.filter((g) => !stood.has(g.id)).map((g) => {
            const rank = groupRank(g.id);
            return { rank, crumb: { ...g, depth: stack.filter((f) => LEVEL_RANK[f.level] < rank).length } };
        }),
    ].sort((a, b) => a.rank - b.rank);
    return [...above.map((a) => a.crumb), ...crumbs.slice(structural)];
}

/**
 * What the drill is asked to enter for the child of the level on show whose mark key is `key`: `dir:<folder>` when the child is
 * a system or an app (by its descriptor's `folder`, whatever slot it was drawn on), else null (a station is entered by its id).
 */
export function folderIdOfMark(level: Pick<LevelDescriptor, 'children'> | undefined, key: string): string | null {
    const folder = level?.children.find((c) => c.key === key)?.folder;
    return folder === undefined ? null : `${FOLDER}${folder}`;
}

/** The mark key a folder id (`dir:<path>`) is drawn on in the level on show; the id itself when it is not a child there. */
export const markOfFolderId = (level: Pick<LevelDescriptor, 'children'> | undefined, id: string): string => {
    const folder = folderOfKey(id);
    return folder === null ? id : level?.children.find((c) => c.folder === folder)?.key ?? id;
};
