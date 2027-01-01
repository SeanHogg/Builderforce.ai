/**
 * Opening an exported office: the models embedded in the file are stored again through the host, each as a file of its own, and the
 * arrangement becomes a room design that refers to them. Loaded with the 3D engine, never with the panel.
 */

import type { CanvasRoomDesign } from '@builderforce/creation-canvas-contract';
import type { RoomPalette } from '@builderforce/stage3d';
import { exportTwin, roomDesignOfTwin, type TwinDocument, type TwinModel } from '@builderforce/stage3d/models';
import type { RoomDesignerPorts } from './roomDesignerTypes';

async function modelFile(model: TwinModel, palette: RoomPalette): Promise<File> {
    const { data } = await exportTwin({
        name: model.name, levels: [], layers: [], models: [model],
        pieces: [{ id: 'model', kind: 'model', position: [0, 0, 0], yaw: 0, scale: [1, 1, 1], mesh: model.id }],
    }, { palette });
    return new File([data], `${model.name.replace(/[^\w-]+/g, '-') || 'model'}.glb`, { type: 'model/gltf-binary' });
}

/** The room design of an office, and how many pieces were lost because their model could not be stored. */
export async function openOffice(office: TwinDocument, { palette, upload }: { palette: RoomPalette } & Pick<RoomDesignerPorts, 'upload'>): Promise<{ design: CanvasRoomDesign; dropped: number }> {
    const stored = new Map<string, { url: string; format: 'glb' }>();
    // One at a time: a file may hold many models, and each is written in memory before it is sent.
    for (const model of office.models) {
        const url = await upload(await modelFile(model, palette));
        if (url) stored.set(model.id, { url, format: 'glb' });
    }
    const { design, dropped } = roomDesignOfTwin(office, stored);
    return { design, dropped: dropped.length };
}
