/** A 3D model's own file on its plinth, at the size the plinth can carry. Drawn by the component the World's room draws an uploaded model with. */

import { useMemo } from 'react';
import type { RoomFurnitureModel } from '@builderforce/creation-canvas-contract';
import { useUploadedModel, type ReadModelFile, type RenderFurnitureModel } from '@builderforce/stage3d';

/** The room over a plinth, in mockup units: as wide as its top, and under the plate that names it. */
export const PLINTH_ROOM = { across: 2.3, height: 1.9 } as const;

/** How much a model of this size is scaled so that it fills the room over its plinth and stays inside it. */
export function plinthScale([width, height, depth]: readonly [number, number, number]): number {
    // Turned any way, it stays over the plinth.
    const scale = Math.min(PLINTH_ROOM.across / Math.hypot(width, depth), PLINTH_ROOM.height / height);
    return Number.isFinite(scale) ? scale : 1;
}

export interface PlinthModelProps {
    file: RoomFurnitureModel;
    readFile: ReadModelFile;
    render: RenderFurnitureModel;
    /** What a file without materials is painted with. */
    color: string;
}

export function PlinthModel({ file, readFile, render, color }: PlinthModelProps) {
    // The file is read once: this and the model drawn below hold the same one.
    const size = useUploadedModel(readFile, file)?.model?.report.size;
    const scale = size ? plinthScale(size) : 1;
    const paint = useMemo(() => ({ color, roughness: 0.7, metalness: 0 }), [color]);
    return <>{render({ model: file, paint, fallback: null, scale: [scale, scale, scale], height: PLINTH_ROOM.height / 2 })}</>;
}
