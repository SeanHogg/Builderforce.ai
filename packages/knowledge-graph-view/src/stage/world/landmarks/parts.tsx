/**
 * The landmark builders' parts (the design's `box()` / `cyl()`, M:1511-1512): a lit `Part` and an instanced `Repeat` for
 * parts a landmark repeats (posts, fins, rings, cabinets, rotors), over the world's ONE shape system (`worldShapes`). Every
 * part takes the world's lit material (`useWorldMaterial`) in a token colour, casts and receives the sun's shadow unless
 * told otherwise, and frees its geometry and instances on unmount.
 */

import { useEffect, useLayoutEffect, useMemo, type Ref } from 'react';
import { InstancedMesh, type BufferGeometry, type Material, type Mesh, type MeshStandardMaterialParameters } from 'three';
import { SHADOWED, useWorldMaterial } from '../worldMaterial';
import { finishInstances, writeInstance } from '../instanceMatrix';
import { useShapeGeometry, type Shape } from '../worldShapes';
import type { Triple } from './landmarkSites';

/** `both` casts and receives the sun's shadow (the default); `receive` lies flat (pads, roads); `none` is a light or a veil. */
export type PartShadow = 'both' | 'receive' | 'none';

const SHADOW_PROPS: Readonly<Record<PartShadow, { castShadow: boolean; receiveShadow: boolean }>> = {
    both: SHADOWED,
    receive: { castShadow: false, receiveShadow: true },
    none: { castShadow: false, receiveShadow: false },
};

export interface PartProps {
    shape: Shape;
    color: string;
    at?: Triple;
    rotation?: Triple;
    /** Material overrides: emissive glow, transparency, metalness (token colours only). */
    surface?: MeshStandardMaterialParameters;
    shadow?: PartShadow;
    /** For a part an idle loop moves or re-tints. */
    meshRef?: Ref<Mesh>;
}

/** One lit mesh. */
export function Part({ shape, color, at, rotation, surface, shadow = 'both', meshRef }: PartProps) {
    const geometry = useShapeGeometry(shape);
    const material = useWorldMaterial(color, surface);
    return <mesh ref={meshRef} geometry={geometry} material={material} position={at} rotation={rotation} {...SHADOW_PROPS[shadow]} />;
}

/** An instanced mesh of `count` copies, rebuilt when its geometry, material or count changes and freed with the part. */
export function useInstances(geometry: BufferGeometry, material: Material, count: number): InstancedMesh {
    const mesh = useMemo(() => new InstancedMesh(geometry, material, count), [geometry, material, count]);
    useEffect(() => () => mesh.dispose(), [mesh]);
    return mesh;
}

/** Writes each copy's place and turn (about the vertical) into the instance matrices. */
export function placeInstances(mesh: InstancedMesh, at: readonly Triple[], yaw?: readonly number[]): void {
    at.forEach(([x, y, z], i) => writeInstance(mesh, i, x, y, z, yaw?.[i] ?? 0));
    finishInstances(mesh, at.length);
    mesh.computeBoundingSphere();
}

export interface RepeatProps {
    shape: Shape;
    color: string;
    /** One entry per copy (keep it a module constant so the matrices are not rewritten every render). */
    at: readonly Triple[];
    yaw?: readonly number[];
    surface?: MeshStandardMaterialParameters;
    shadow?: PartShadow;
}

/** The same part, several times, in one draw. */
export function Repeat({ shape, color, at, yaw, surface, shadow = 'both' }: RepeatProps) {
    const mesh = useInstances(useShapeGeometry(shape), useWorldMaterial(color, surface), at.length);
    useLayoutEffect(() => placeInstances(mesh, at, yaw), [mesh, at, yaw]);
    const { castShadow, receiveShadow } = SHADOW_PROPS[shadow];
    return <primitive object={mesh} castShadow={castShadow} receiveShadow={receiveShadow} />;
}

/** The plinth a creation stands on (the design's `plinth()`, M:2702). */
export function Plinth({ color }: { color: string }) {
    return <Part shape={PLINTH} color={color} at={PLINTH_AT} />;
}
/** How high a plinth is: what stands on it starts here. */
export const PLINTH_TOP = 1;
const PLINTH: Shape = ['cyl', 1.2, 1.4, PLINTH_TOP];
const PLINTH_AT: Triple = [0, PLINTH_TOP / 2, 0];
