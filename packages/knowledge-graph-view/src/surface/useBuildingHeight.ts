/**
 * The Map / 3D building-height choice (the design's `heightPick`): Layers, Lines, Parts or Changes. ONE module-level store, so the
 * toolbar's picker (`SceneOverlay`) and the stage (`StageHost`, which puts it in the placement request) read the same
 * value without it travelling through the view's props. The choice is kept per viewer in localStorage (`viewerStorage`);
 * the stored value is read on first use, so a viewer never sees the default for a frame first.
 *
 * Until the viewer chooses, the height is the host's default: Layers in the Agent World (the mockup's `HEIGHTS`, M:2800,
 * first and current), Lines on the classic report view (the tool-result `CodeAuditVisualizer`, which has no world shell).
 * The host is read off `WorldGraphContext`, so callers pass nothing.
 */

import { useCallback, useContext, useSyncExternalStore } from 'react';
import { BUILDING_HEIGHTS, DEFAULT_BUILDING_HEIGHT, WORLD_BUILDING_HEIGHT, type BuildingHeight } from '../compute/tasks/placement/buildingHeight';
import { WorldGraphContext } from '../viewSpec/worldGraph';
import { readStored, writeStored } from './viewerStorage';

export const BUILDING_HEIGHT_KEY = 'kg.buildingHeight.v1';

/** `undefined`: storage not read yet; `null`: the viewer has not chosen. */
let chosen: BuildingHeight | null | undefined;
const listeners = new Set<() => void>();

const isHeight = (v: unknown): v is BuildingHeight => BUILDING_HEIGHTS.includes(v as BuildingHeight);

/** The host's height before the viewer chooses: Layers in the world, Lines elsewhere. */
export const defaultBuildingHeight = (world: boolean): BuildingHeight => (world ? WORLD_BUILDING_HEIGHT : DEFAULT_BUILDING_HEIGHT);

function choice(): BuildingHeight | null {
    if (chosen === undefined) {
        const stored = typeof window === 'undefined' ? null : readStored(BUILDING_HEIGHT_KEY);
        chosen = isHeight(stored) ? stored : null;
    }
    return chosen;
}

export function getBuildingHeight(world = false): BuildingHeight {
    return choice() ?? defaultBuildingHeight(world);
}

export function setBuildingHeight(next: BuildingHeight): void {
    if (next === choice()) return;
    chosen = next;
    writeStored(BUILDING_HEIGHT_KEY, next);
    for (const l of [...listeners]) l();
}

/** Forgets the in-memory choice (the next read re-reads storage): for tests. */
export function resetBuildingHeight(): void { chosen = undefined; }

const subscribe = (l: () => void): (() => void) => { listeners.add(l); return () => { listeners.delete(l); }; };

export function useBuildingHeight(): BuildingHeight {
    const world = useContext(WorldGraphContext) !== null;
    const read = useCallback(() => getBuildingHeight(world), [world]);
    const server = useCallback(() => defaultBuildingHeight(world), [world]);
    return useSyncExternalStore(subscribe, read, server);
}
