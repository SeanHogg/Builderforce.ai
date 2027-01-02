/**
 * The world's ONE shape system (the design's `box()` / `cyl()`, M:1511-1512): a table of named three.js geometries, a
 * `Shape` value naming one and its arguments, and `useShapeGeometry`, one memoised geometry per shape value freed when the
 * shape changes or its owner unmounts. Every 3D mesh of the world (landmark parts, the board's cards and pad, the kiosks'
 * boxes and screens, the HQ's shell, the lots' unit box) takes its geometry from here. Not the 2D node outlines of the
 * graph (`shapes.ts`, `marks/shapeGeometry.ts`): those are a different concern.
 */

import { useEffect, useMemo } from 'react';
import {
    BoxGeometry, CircleGeometry, ConeGeometry, CylinderGeometry, ExtrudeGeometry, IcosahedronGeometry, PlaneGeometry, Shape as Outline,
    SphereGeometry, TorusGeometry, TorusKnotGeometry, type BufferGeometry,
} from 'three';

/** A `w` × `d` rectangle on the ground, its corners rounded by `rw` along the width and `rd` along the depth. */
function roundedOutline(w: number, d: number, rw: number, rd: number): Outline {
    const a = w / 2, b = d / 2, s = new Outline();
    s.moveTo(-a + rw, -b);
    s.lineTo(a - rw, -b);
    s.quadraticCurveTo(a, -b, a, -b + rd);
    s.lineTo(a, b - rd);
    s.quadraticCurveTo(a, b, a - rw, b);
    s.lineTo(-a + rw, b);
    s.quadraticCurveTo(-a, b, -a, b - rd);
    s.lineTo(-a, -b + rd);
    s.quadraticCurveTo(-a, -b, -a + rw, -b);
    return s;
}

/** The closed line through `xy` (x, y, x, y, …). */
function polygonOutline(xy: readonly number[]): Outline {
    const s = new Outline();
    for (let i = 0; i + 1 < xy.length; i += 2) {
        if (i) s.lineTo(xy[i]!, xy[i + 1]!); else s.moveTo(xy[i]!, xy[i + 1]!);
    }
    return s;
}

const SHAPES = {
    box: (w: number, h: number, d: number) => new BoxGeometry(w, h, d),
    /** A box whose four upright edges are rounded (the design's `box(…, r)`), centred; `rd` when the depth is rounded by another amount. */
    rounded: (w: number, h: number, d: number, rw: number, rd = rw) =>
        new ExtrudeGeometry(roundedOutline(w, d, rw, rd), { depth: h, bevelEnabled: false, curveSegments: 6 }).rotateX(-Math.PI / 2).translate(0, -h / 2, 0),
    /** A flat outline in x and y (`x, y, x, y, …`), `depth` thick, its middle at z = 0. */
    prism: (depth: number, ...xy: number[]) => new ExtrudeGeometry(polygonOutline(xy), { depth, bevelEnabled: false }).translate(0, 0, -depth / 2),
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
