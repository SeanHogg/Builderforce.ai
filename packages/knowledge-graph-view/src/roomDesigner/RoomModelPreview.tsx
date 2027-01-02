/**
 * The chosen model, before it is placed, to look at from all sides. Its own file, so three is loaded with the first preview.
 * The model belongs to `useModelImport`, which frees it: nothing here does.
 */

import { useEffect } from 'react';
import { useThree } from '@react-three/fiber';
import { MeshStandardMaterial } from 'three';
import { ModelOrbitView } from '@builderforce/stage3d';
import type { ImportedModel } from '@builderforce/stage3d/models';

/** A file without materials is shown in the colour the room will give it. */
function Paint({ color }: { color: string }) {
    const { scene, invalidate } = useThree();
    useEffect(() => {
        const paint = new MeshStandardMaterial({ color, roughness: 0.7, flatShading: true });
        scene.overrideMaterial = paint;
        invalidate();
        return () => {
            scene.overrideMaterial = null;
            paint.dispose();
        };
    }, [scene, invalidate, color]);
    return null;
}

export default function RoomModelPreview({ model, color }: { model: ImportedModel; color: string }) {
    return <ModelOrbitView size={model.report.size}>
        {model.paintable && <Paint color={color} />}
        <primitive object={model.object} dispose={null} />
    </ModelOrbitView>;
}
