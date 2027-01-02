/**
 * One geometry drawn once for every object, each copy where its object stands. It follows a drag and a resize step by step
 * (`FieldPreview`) without a render, and rewrites nothing for the gestures that move no object.
 */

import { useLayoutEffect } from 'react';
import { useThree } from '@react-three/fiber';
import { Color, type BufferGeometry, type Material, type Matrix4 } from 'three';
import type { GroundRect } from '../../../../viewSpec/worldEditing';
import { finishInstances } from '../../instanceMatrix';
import { useInstances } from '../../landmarks/parts';
import type { FieldObject } from '../fieldObjects';
import { previewRect, type FieldPreview } from '../fieldPreview';

/** Where a copy goes in its object's rectangle. It may hand back a scratch matrix. */
export type PlaceCopy = (rect: GroundRect, object: FieldObject) => Matrix4;

export interface ObjectCopiesProps {
    name: string;
    geometry: BufferGeometry;
    material: Material;
    /** At least one. Keep the list between renders. */
    objects: readonly FieldObject[];
    preview: FieldPreview;
    /** Keep it between renders. */
    place: PlaceCopy;
    /** The colour each copy takes; absent ⇒ the geometry's own. Keep it between renders. */
    tint?: ((object: FieldObject) => string) | undefined;
    order?: number;
    casts?: boolean;
    receives?: boolean;
}

const paint = new Color();

export function ObjectCopies({ name, geometry, material, objects, preview, place, tint, order = 0, casts = false, receives = false }: ObjectCopiesProps) {
    const invalidate = useThree((state) => state.invalidate);
    const mesh = useInstances(geometry, material, objects.length);
    useLayoutEffect(() => {
        if (!tint) return;
        objects.forEach((object, i) => mesh.setColorAt(i, paint.set(tint(object))));
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
        invalidate();
    }, [mesh, objects, tint, invalidate]);
    useLayoutEffect(() => {
        let drawn: Pick<FieldPreview['state'], 'offsets' | 'size'> | null = null;
        const write = () => {
            const { state } = preview;
            if (drawn && drawn.offsets === state.offsets && drawn.size === state.size) return;
            drawn = state;
            objects.forEach((object, i) => mesh.setMatrixAt(i, place(previewRect(object.row.id, object.at, state), object)));
            finishInstances(mesh, objects.length);
            mesh.computeBoundingSphere();
            invalidate();
        };
        write();
        return preview.subscribe(write);
    }, [mesh, objects, preview, place, invalidate]);
    return <primitive object={mesh} name={name} renderOrder={order} castShadow={casts} receiveShadow={receives} dispose={null} />;
}
