/**
 * Where somebody stands at a piece of the HQ room that is bound to them, or to the meeting or session they are in (a room
 * design's schema 3 `binding`). On the piece's own floor and in the room's frame, as `hqSeats` reads the chairs. Pure.
 */

import { ROOM_FURNITURE_SPECS, roomPieceFootprint, roomPointFrom, visibleRoomFurniture, type CanvasRoomDesign, type RoomFurniture } from '@builderforce/creation-canvas-contract';
import { worldPiecePlace, type SlotPosition } from '@builderforce/agent-world/stage';
import { HQ_BASE } from './hqLayout';
import { HQ_FLOOR_HEIGHT } from './hqShell';

/** A step off the piece's edge, metres: the figure's own half width and a little air. */
const STEP = 0.45;

/** The point in the piece's own frame where a person uses it: its first seat, else a step off its near edge; on it, if it can be walked on. */
function standPoint(piece: RoomFurniture): [number, number, number] {
    const spec = ROOM_FURNITURE_SPECS[piece.kind];
    const seat = spec.seats[0];
    if (seat) return [seat[0] * piece.scale[0], 0, seat[1] * piece.scale[2]];
    if (!spec.solid) return [0, 0, 0];
    return [0, 0, (roomPieceFootprint(piece)[2] * piece.scale[2]) / 2 + STEP];
}

/** One slot per bound piece that is shown, facing the piece, world units. Its id is the place `roomBindings` names. `hq`: as `hqSeats`. */
export function hqPieceStands(design: CanvasRoomDesign, unit: number, hq = { x: 0, z: 0 }): SlotPosition[] {
    const floor = (HQ_BASE + HQ_FLOOR_HEIGHT / 2) * unit;
    return visibleRoomFurniture(design).filter((piece) => piece.binding).map((piece) => {
        const [x, y, z] = roomPointFrom(piece, standPoint(piece));
        // Towards the piece's far side: a person on a rug faces across it.
        const [lookX, , lookZ] = roomPointFrom(piece, [0, 0, -1]);
        return { id: worldPiecePlace(piece.id), x: (hq.x + x) * unit, y: floor + y * unit, z: (hq.z + z) * unit, look: { x: (hq.x + lookX) * unit, z: (hq.z + lookZ) * unit } };
    });
}
