/**
 * The Map / 3D building-height choice (the design's `heightPick`): Lines, Parts or Changes. ONE module-level store, so the
 * toolbar's picker (`SceneOverlay`) and the stage (`StageHost`, which puts it in the placement request) read the same
 * value without it travelling through the view's props. The choice is kept per viewer in localStorage (`viewerStorage`);
 * the stored value is read on first use, so a viewer never sees the default for a frame first.
 */

import { useSyncExternalStore } from 'react';
import { BUILDING_HEIGHTS, DEFAULT_BUILDING_HEIGHT, type BuildingHeight } from '../compute/tasks/placement/buildingHeight';
import { readStored, writeStored } from './viewerStorage';

export const BUILDING_HEIGHT_KEY = 'kg.buildingHeight.v1';

let current: BuildingHeight | null = null;
const listeners = new Set<() => void>();

const isHeight = (v: unknown): v is BuildingHeight => BUILDING_HEIGHTS.includes(v as BuildingHeight);

export function getBuildingHeight(): BuildingHeight {
    if (current === null) {
        const stored = typeof window === 'undefined' ? null : readStored(BUILDING_HEIGHT_KEY);
        current = isHeight(stored) ? stored : DEFAULT_BUILDING_HEIGHT;
    }
    return current;
}

export function setBuildingHeight(next: BuildingHeight): void {
    if (next === getBuildingHeight()) return;
    current = next;
    writeStored(BUILDING_HEIGHT_KEY, next);
    for (const l of [...listeners]) l();
}

/** Forgets the in-memory choice (the next read re-reads storage): for tests. */
export function resetBuildingHeight(): void { current = null; }

const subscribe = (l: () => void): (() => void) => { listeners.add(l); return () => { listeners.delete(l); }; };

export function useBuildingHeight(): BuildingHeight {
    return useSyncExternalStore(subscribe, getBuildingHeight, () => DEFAULT_BUILDING_HEIGHT);
}
