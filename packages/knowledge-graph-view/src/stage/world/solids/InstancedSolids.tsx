/**
 * Many small solids of a few shapes, each in its own tone, as ONE instanced mesh per shape: the island's trees and lamps, the towns'
 * ground and their buildings. A solid names a tone, not a colour, so a theme change repaints the copies and lays nothing out again.
 * Design units; `y` is where a solid stands, not its middle. The geometry, the material and the instances are freed on unmount.
 */

import { useLayoutEffect, useMemo } from 'react';
import { Color, type InstancedMesh } from 'three';
import { useThree } from '@react-three/fiber';
import { finishInstances, writeInstance } from '../instanceMatrix';
import { useInstances, type PartShadow } from '../landmarks/parts';
import { useWorldMaterial } from '../worldMaterial';
import { UNIT_BOX, useShapeGeometry, type Shape } from '../worldShapes';

/** Each shape fills a 1 × 1 × 1 cube, so a solid's size is its instance's scale. */
const UNIT_SHAPES = {
    box: UNIT_BOX,
    cyl: ['cyl', 0.5, 0.5, 1, 12],
    cone: ['cone', 0.5, 1, 7],
    /** A hipped roof: four sides, square. Its corners lie on the cube's once it is turned (`ROOF_TURN`). */
    roof: ['cone', Math.SQRT1_2, 1, 4],
} as const satisfies Record<string, Shape>;

export type SolidShape = keyof typeof UNIT_SHAPES;
export const SOLID_SHAPES = Object.keys(UNIT_SHAPES) as SolidShape[];

const ROOF_TURN = Math.PI / 4;

export interface Solid<Tone extends string = string> {
    readonly shape: SolidShape;
    readonly x: number;
    readonly y: number;
    readonly z: number;
    readonly w: number;
    readonly h: number;
    readonly d: number;
    /** About the vertical, radians. A roof is never turned: it is square. */
    readonly turn?: number;
    readonly tone: Tone;
}

const paint = new Color();

/** Writes every solid's place, size and colour into its copy. */
export function writeSolids<Tone extends string>(mesh: InstancedMesh, solids: readonly Solid<Tone>[], tones: Readonly<Record<Tone, string>>): void {
    solids.forEach(({ shape, x, y, z, w, h, d, turn = 0, tone }, i) => {
        writeInstance(mesh, i, x, y + h / 2, z, shape === 'roof' ? ROOF_TURN : turn, w, h, d);
        mesh.setColorAt(i, paint.set(tones[tone]));
    });
    finishInstances(mesh, solids.length);
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
}

export interface InstancedSolidsProps<Tone extends string> {
    /** Keep the list between renders: a new one writes every copy again. */
    solids: readonly Solid<Tone>[];
    tones: Readonly<Record<Tone, string>>;
    name: string;
    shadow?: PartShadow;
}

interface OneShapeProps<Tone extends string> extends InstancedSolidsProps<Tone> { shape: SolidShape }

function OneShape<Tone extends string>({ shape, solids, tones, name, shadow = 'receive' }: OneShapeProps<Tone>) {
    const invalidate = useThree((state) => state.invalidate);
    const mesh = useInstances(useShapeGeometry(UNIT_SHAPES[shape]), useWorldMaterial(), solids.length);
    useLayoutEffect(() => {
        mesh.name = `${name}-${shape}`;
        writeSolids(mesh, solids, tones);
        invalidate();
    }, [mesh, name, shape, solids, tones, invalidate]);
    return <primitive object={mesh} castShadow={shadow === 'both'} receiveShadow={shadow !== 'none'} dispose={null} />;
}

export function InstancedSolids<Tone extends string>({ solids, ...rest }: InstancedSolidsProps<Tone>) {
    const byShape = useMemo(() => SOLID_SHAPES.map((shape) => ({ shape, own: solids.filter((solid) => solid.shape === shape) })), [solids]);
    return <>{byShape.map(({ shape, own }) => (own.length ? <OneShape key={shape} shape={shape} solids={own} {...rest} /> : null))}</>;
}
