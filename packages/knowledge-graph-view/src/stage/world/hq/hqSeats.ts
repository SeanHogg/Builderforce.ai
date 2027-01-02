/**
 * The HQ room's seats in the world (mockup M:1887-1889: an agent with nowhere to work sits at an HQ seat). The seats are the
 * room design's own chairs (`roomDesignSeats`, the ONE reading of where a person sits), stood on the HQ's floor at the
 * world's centre and scaled by the layer's unit, as `HqRoomLayer` draws the room. Pure.
 */

import { roomDesignSeats, type CanvasRoomDesign } from '@builderforce/creation-canvas-contract';
import type { Seat } from '@builderforce/agent-world/stage';
import { HQ_BASE } from './hqLayout';
import { HQ_FLOOR_HEIGHT } from './hqShell';

/** Every seat of the HQ room, in furniture order, world units. A room with no seated furniture has none. `hq`: its middle, design units (`hqAt`). */
export function hqSeats(design: CanvasRoomDesign, unit: number, hq = { x: 0, z: 0 }): Seat[] {
    const floor = (HQ_BASE + HQ_FLOOR_HEIGHT / 2) * unit;
    // The room's yaw 0 seats a person looking toward −Z, as the stage figure's yaw 0 faces: the turn carries over as it is.
    return roomDesignSeats(design).map(({ position: [x, y, z], yaw }) => ({ x: (hq.x + x) * unit, y: floor + y * unit, z: (hq.z + z) * unit, yaw }));
}
