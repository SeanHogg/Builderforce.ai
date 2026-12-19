/**
 * The world's ONE shape system (the design's `box()` / `cyl()`, M:1511-1512): a table of named three.js geometries, a
 * `Shape` value naming one and its arguments, and `useShapeGeometry`, one memoised geometry per shape value freed when the
 * shape changes or its owner unmounts. Every 3D mesh of the world (landmark parts, the board's cards and pad, the kiosks'
 * boxes and screens, the HQ's shell, the lots' unit box) takes its geometry from here. Not the 2D node outlines of the
 * graph (`shapes.ts`, `marks/shapeGeometry.ts`): those are a different concern.
 */

import { useEffect, useMemo } from 'react';
import {
    BoxGeometry, CircleGeometry, ConeGeometry, CylinderGeometry, IcosahedronGeometry, PlaneGeometry, SphereGeometry,
    TorusGeometry, TorusKnotGeometry, type BufferGeometry,
} from 'three';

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
    /** A flat sheet facing +z (a board card, a kiosk screen, the HQ diorama). */
    plane: (w: number, h: number) => new PlaneGeometry(w, h),
} satisfies Record<string, (...args: number[]) => BufferGeometry>;

export type ShapeName = keyof typeof SHAPES;
/** A shape and its geometry's arguments, e.g. `['box', 4.4, 2.3, 3]` (mockup units). */
export type Shape = { [K in ShapeName]: readonly [K, ...Parameters<(typeof SHAPES)[K]>] }[ShapeName];

/** A box shape from its `[width, height, depth]`. */
export function boxShape([w, h, d]: readonly [number, number, number]): Shape {
    return ['box', w, h, d];
}

/** The world's unit box (1 × 1 × 1): a mesh or an instance scales it to its size, so a layer draws every box over one geometry. */
export const UNIT_BOX: Shape = ['box', 1, 1, 1];

/** A new geometry for `shape`; the caller owns and disposes it. */
export function shapeGeometry(shape: Shape): BufferGeometry {
    const [name, ...args] = shape;
    return (SHAPES[name] as (...values: number[]) => BufferGeometry)(...(args as number[]));
}

/** One geometry per shape value, freed when the shape changes or the component unmounts. */
export function useShapeGeometry(shape: Shape): BufferGeometry {
    const key = shape.join(',');
    // eslint-disable-next-line react-hooks/exhaustive-deps
    const geometry = useMemo(() => shapeGeometry(shape), [key]);
    useEffect(() => () => geometry.dispose(), [geometry]);
    return geometry;
}
