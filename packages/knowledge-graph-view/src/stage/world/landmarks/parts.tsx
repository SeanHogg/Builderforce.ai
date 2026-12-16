/**
 * The landmark builders' parts (the design's `box()` / `cyl()`, M:1511-1512): ONE shape table, a lit `Part` and an
 * instanced `Repeat` for parts a landmark repeats (posts, fins, rings, cabinets, rotors). Every part takes the world's
 * lit material (`useWorldMaterial`) in a token colour, casts and receives the sun's shadow unless told otherwise, and
 * frees its geometry and instances on unmount.
 */

import { useEffect, useLayoutEffect, useMemo, type Ref } from 'react';
import {
    BoxGeometry, CircleGeometry, ConeGeometry, CylinderGeometry, IcosahedronGeometry, InstancedMesh, Matrix4, Quaternion,
    SphereGeometry, TorusGeometry, TorusKnotGeometry, Vector3, type BufferGeometry, type Material, type Mesh,
    type MeshStandardMaterialParameters,
} from 'three';
import { SHADOWED, useWorldMaterial } from '../worldMaterial';
import type { Triple } from './landmarkSites';

const SHAPES = {
    box: (w: number, h: number, d: number) => new BoxGeometry(w, h, d),
    cyl: (top: number, bottom: number, h: number, segments = 24) => new CylinderGeometry(top, bottom, h, segments),
    cone: (r: number, h: number, segments: number) => new ConeGeometry(r, h, segments),
    sphere: (r: number, width: number, height: number) => new SphereGeometry(r, width, height),
    /** The upper half of a sphere (the test lab's dome). */
    dome: (r: number, width: number, height: number) => new SphereGeometry(r, width, height, 0, Math.PI * 2, 0, Math.PI / 2),
    torus: (r: number, tube: number, radial: number, tubular: number, arc = Math.PI * 2) => new TorusGeometry(r, tube, radial, tubular, arc),
    knot: (r: number, tube: number, tubular: number, radial: number) => new TorusKnotGeometry(r, tube, tubular, radial),
    ico: (r: number, detail: number) => new IcosahedronGeometry(r, detail),
    /** The upper half of a disc (the game portal's face). */
    halfDisc: (r: number, segments: number) => new CircleGeometry(r, segments, 0, Math.PI),
} satisfies Record<string, (...args: number[]) => BufferGeometry>;

export type ShapeName = keyof typeof SHAPES;
/** A shape and its geometry's arguments, e.g. `['box', 4.4, 2.3, 3]` (mockup units). */
export type Shape = { [K in ShapeName]: readonly [K, ...Parameters<(typeof SHAPES)[K]>] }[ShapeName];

export function shapeGeometry(shape: Shape): BufferGeometry {
    const [name, ...args] = shape;
    return (SHAPES[name] as (...values: number[]) => BufferGeometry)(...(args as number[]));
}

/** One geometry per shape value, freed when the shape changes or the part unmounts. */
export function useShapeGeometry(shape: Shape): BufferGeometry {
    const key = shape.join(',');
    // eslint-disable-next-line react-hooks/exhaustive-deps
    const geometry = useMemo(() => shapeGeometry(shape), [key]);
    useEffect(() => () => geometry.dispose(), [geometry]);
    return geometry;
}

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

const UP = new Vector3(0, 1, 0);

/** An instanced mesh of `count` copies, rebuilt when its geometry, material or count changes and freed with the part. */
export function useInstances(geometry: BufferGeometry, material: Material, count: number): InstancedMesh {
    const mesh = useMemo(() => new InstancedMesh(geometry, material, count), [geometry, material, count]);
    useEffect(() => () => mesh.dispose(), [mesh]);
    return mesh;
}

/** Writes each copy's place and turn (about the vertical) into the instance matrices. */
export function placeInstances(mesh: InstancedMesh, at: readonly Triple[], yaw?: readonly number[]): void {
    const matrix = new Matrix4(), turn = new Quaternion(), one = new Vector3(1, 1, 1), point = new Vector3();
    at.forEach(([x, y, z], i) => mesh.setMatrixAt(i, matrix.compose(point.set(x, y, z), turn.setFromAxisAngle(UP, yaw?.[i] ?? 0), one)));
    mesh.instanceMatrix.needsUpdate = true;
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
const PLINTH: Shape = ['cyl', 1.2, 1.4, 1];
const PLINTH_AT: Triple = [0, 0.5, 0];
