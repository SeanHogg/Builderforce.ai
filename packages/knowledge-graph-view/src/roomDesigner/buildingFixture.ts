/** Test fixture: a building with a storey above the ground and one below it, and pieces standing in one another on the ground. */
import type { CanvasRoomDesign, RoomFurniture } from '@builderforce/creation-canvas-contract';

export const piece = (id: string, extra: Partial<RoomFurniture> = {}): RoomFurniture => ({ id, kind: 'desk', position: [0, 0, 0], yaw: 0, scale: [1, 1, 1], ...extra });

/** A desk holding a lamp that holds a plant, a sofa beside it, a shelf in the cellar and a chair upstairs. */
export const building = (extra: Partial<CanvasRoomDesign> = {}): CanvasRoomDesign => ({
    schemaVersion: 3, layout: 'custom', floor: { width: 12, depth: 10 }, wall: { height: 3 },
    levels: [{ id: 'cellar', name: 'Cellar', elevation: -3, height: 3 }, { id: 'upstairs', name: 'Upstairs', elevation: 3, height: 3 }],
    furniture: [
        piece('desk', { position: [2, 0, 1], yaw: Math.PI / 2 }),
        piece('lamp', { kind: 'lamp', parentId: 'desk', position: [0.2, 0.74, 0] }),
        piece('plant', { kind: 'plant', parentId: 'lamp', position: [0, 1, 0] }),
        piece('sofa', { kind: 'sofa', position: [-3, 0, 0] }),
        piece('shelf', { kind: 'shelf', levelId: 'cellar' }),
        piece('chair', { kind: 'chair', levelId: 'upstairs' }),
    ],
    ...extra,
});
