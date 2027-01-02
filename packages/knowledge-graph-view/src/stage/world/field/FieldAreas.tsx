/**
 * What lies on the field itself: the fenced areas (a board's frames) and the ink drawings. Each is one tagged object, so its
 * badge, its action bar and its pick are the ones every other place has.
 */

import { useLayoutEffect, useMemo } from 'react';
import type { ThemeColors, WorldColors } from '../../../scene/themeTokens';
import { finishInstances, writeInstance } from '../instanceMatrix';
import { Part, useInstances } from '../landmarks/parts';
import { placeHandle } from '../placeHandle';
import { useWorldMaterial } from '../worldMaterial';
import { UNIT_BOX, useShapeGeometry } from '../worldShapes';
import { FAINT, faintly } from './faint';
import type { FieldObject } from './fieldObjects';
import { FieldWords } from './FieldWords';
import { fenceBoxes } from './fence';
import { GROUND_ORDER } from './groundOrder';
import { isWords } from './inkWords';
import { toneOf } from './ribbons';
import { useRibbonMesh } from './useRibbonMesh';

const FLOOR_HEIGHT = 0.03;
/** Ink lies over the streets, and goes under the objects that stand on the ground. */
const INK_Y = 0.1;
const INK_ORDER = GROUND_ORDER.ink;
const FLOOR_SURFACE = { transparent: true, opacity: 0.55, depthWrite: false } as const;
const FAINT_FENCE = { transparent: true, opacity: FAINT } as const;

export function FieldFrame({ object: { row, at }, colors, world }: { object: FieldObject; colors: ThemeColors; world: WorldColors | null }) {
    const boxes = useMemo(() => fenceBoxes(at.width, at.depth), [at.width, at.depth]);
    const fence = useInstances(useShapeGeometry(UNIT_BOX), useWorldMaterial(world?.placeTrim ?? colors.muted, at.hidden ? FAINT_FENCE : undefined), boxes.length);
    useLayoutEffect(() => {
        boxes.forEach(({ at: [x, y, z], size: [w, h, d] }, i) => writeInstance(fence, i, x, y, z, 0, w, h, d));
        finishInstances(fence, boxes.length);
        fence.computeBoundingBox();
        fence.computeBoundingSphere();
    }, [fence, boxes]);
    return <group userData={placeHandle(row)}>
        <group position={[at.x, 0, at.z]}>
            <Part shape={['box', at.width, FLOOR_HEIGHT, at.depth]} color={colors.accentSoft} at={[0, FLOOR_HEIGHT / 2, 0]} surface={{ ...FLOOR_SURFACE, opacity: faintly(at, FLOOR_SURFACE.opacity) }} shadow="receive" />
            <primitive object={fence} />
        </group>
    </group>;
}

export function FieldInk({ object: { row, at } }: { object: FieldObject }) {
    const mesh = useRibbonMesh((ribbons) => {
        for (const mark of at.ink ?? []) if (!mark.text) ribbons.strip(mark.points, mark.width / 2, INK_Y, toneOf(mark.colour, faintly(at, mark.opacity)));
    }, [at.ink, at.hidden], INK_ORDER);
    return <group userData={placeHandle(row)}><group position={[at.x, 0, at.z]}>
        <primitive object={mesh} />
        {at.ink?.map((mark, index) => isWords(mark) && <FieldWords key={index} mark={mark} y={INK_Y} order={INK_ORDER} opacity={faintly(at, mark.opacity)} />)}
    </group></group>;
}

/** The ground reaches this far from the middle of the world; objects further out stand on a sheet of their own. */
const GROUND_HALF = 148;
const SHEET_MARGIN = 6;

/** The sheet under objects that stand beyond the world's ground; null while the ground holds them all. */
export function fieldSheet(bounds: { x: number; z: number; width: number; depth: number } | null) {
    if (!bounds) return null;
    const reach = Math.max(Math.abs(bounds.x) + bounds.width / 2, Math.abs(bounds.z) + bounds.depth / 2);
    return reach <= GROUND_HALF ? null : { ...bounds, width: bounds.width + SHEET_MARGIN * 2, depth: bounds.depth + SHEET_MARGIN * 2 };
}

export function FieldSheet({ bounds, colour }: { bounds: NonNullable<ReturnType<typeof fieldSheet>>; colour: string }) {
    return <Part shape={['box', bounds.width, 0.01, bounds.depth]} color={colour} at={[bounds.x, 0, bounds.z]} shadow="receive" />;
}
