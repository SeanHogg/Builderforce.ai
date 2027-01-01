/**
 * The floors of the HQ's other storeys: one see-through slab per level on show (`levelsInView`), its top at the level's elevation,
 * so what stands on a level stands on something. Drawn in the furniture's frame (the ground floor's top is y 0) and outside the
 * shell's tagged group: a slab is scenery, never the HQ's door. Narrow props, no context.
 */

import type { RoomLevel } from '@builderforce/creation-canvas-contract';
import { Part } from '../landmarks/parts';
import type { Triple } from '../landmarks/landmarkSites';
import { boxShape } from '../worldShapes';
import { HQ_FLOOR_HEIGHT } from './hqShell';

const SLAB_SURFACE = { transparent: true, opacity: 0.55 } as const;

/** Where a level's slab is centred: its top is the level's floor. */
export const levelSlabAt = ({ elevation }: Pick<RoomLevel, 'elevation'>): Triple => [0, elevation - HQ_FLOOR_HEIGHT / 2, 0];

export function HqLevels({ levels, width, depth, color }: { levels: readonly RoomLevel[]; width: number; depth: number; color: string }) {
    return <>{levels.map((level) => (
        <Part key={level.id} shape={boxShape([width, HQ_FLOOR_HEIGHT, depth])} color={color} at={levelSlabAt(level)} surface={SLAB_SURFACE} shadow="receive" />
    ))}</>;
}
