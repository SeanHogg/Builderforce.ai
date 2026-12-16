/**
 * The construction scenery's boxes of differing sizes (every street, every ghost): the landmark parts' instancing
 * (`useShapeGeometry`, `useInstances` from `landmarks/parts`) on ONE unit box, each copy scaled to its size. Parts of one
 * size use the landmarks' `Repeat` directly. Sizes and centres are mockup units; the world's lit material in a token colour;
 * the geometry, instances and material are freed on unmount.
 */

import { useLayoutEffect } from 'react';
import { type MeshStandardMaterialParameters } from 'three';
import { useThree } from '@react-three/fiber';
import { useWorldMaterial } from '../worldMaterial';
import { composeInstance, finishInstances } from '../instanceMatrix';
import { useInstances, useShapeGeometry, type PartShadow, type Shape } from '../landmarks/parts';

/** A box: centre, size and a turn about y (radians). */
export interface Box { x: number; y: number; z: number; w: number; h: number; d: number; turn?: number }

const UNIT_BOX: Shape = ['box', 1, 1, 1];

/** The instance matrices of `boxes`, 16 floats each (exported for the tests). */
export function boxMatrices(boxes: readonly Box[], out = new Float32Array(boxes.length * 16)): Float32Array {
    boxes.forEach((b, i) => composeInstance(b.x, b.y, b.z, b.turn ?? 0, b.w, b.h, b.d).toArray(out, i * 16));
    return out;
}

export interface InstancedBoxesProps {
    boxes: readonly Box[];
    color: string;
    name: string;
    /** Material overrides (a translucent ghost). */
    surface?: MeshStandardMaterialParameters;
    shadow?: PartShadow;
}

export function InstancedBoxes({ boxes, color, name, surface, shadow = 'receive' }: InstancedBoxesProps) {
    const invalidate = useThree((state) => state.invalidate);
    const mesh = useInstances(useShapeGeometry(UNIT_BOX), useWorldMaterial(color, surface), Math.max(1, boxes.length));
    useLayoutEffect(() => {
        mesh.name = name;
        mesh.frustumCulled = false;
        mesh.instanceMatrix.array.set(boxMatrices(boxes));
        finishInstances(mesh, boxes.length);
        invalidate();
    }, [mesh, boxes, name, invalidate]);
    return boxes.length ? <primitive object={mesh} castShadow={shadow === 'both'} receiveShadow={shadow !== 'none'} dispose={null} /> : null;
}
