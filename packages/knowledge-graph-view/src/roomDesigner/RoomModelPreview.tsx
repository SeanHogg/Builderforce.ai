/**
 * The chosen model, before it is placed: turn it with the pointer, seen from a distance that fits all of it. Its own file, so three is
 * loaded with the first preview. The model belongs to `useModelImport`, which frees it: nothing here does.
 */

import { useEffect, useMemo } from 'react';
import { useThree } from '@react-three/fiber';
import { MeshStandardMaterial } from 'three';
import { StageViewport } from '@builderforce/stage3d/stage';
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
    const [width, height, depth] = model.report.size;
    const reach = Math.max(Math.hypot(width, height, depth), 0.01);
    const view = useMemo(() => ({ mode: 'orbit' as const, orbit: { target: [0, height / 2, 0] as [number, number, number], minDistance: reach * 0.4, maxDistance: reach * 4 } }), [height, reach]);
    const camera = useMemo(() => ({
        fov: 40, near: reach / 100, far: reach * 20, position: [reach * 0.9, height / 2 + reach * 0.6, reach * 1.1] as [number, number, number],
    }), [height, reach]);
    // Keyed by its size: a camera is only read when the canvas is made.
    return <StageViewport key={reach} view={view} camera={camera} style={{ touchAction: 'none' }}>
        <hemisphereLight intensity={1.6} />
        <directionalLight position={[reach, reach * 2, reach]} intensity={1.8} />
        {model.paintable && <Paint color={color} />}
        <primitive object={model.object} dispose={null} />
    </StageViewport>;
}
