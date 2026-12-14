import { interiorCameraTarget } from "./camera.js";
import { WORLD_ELEVATOR, WORLD_GEOMETRY } from "./constants.js";
import { WORLD_COLOR_TOKENS, worldViewport } from "./theme.js";
import type {
  ElevatorFloor,
  ElevatorPlacement,
  ElevatorOptions,
  ExplodedFloorPlacement,
  ExplodedInteriorPlacement,
  ExplodedRoomPlacement,
  WorldBuildingPlacement,
} from "./types.js";

export function explodeWorldBuilding(building: WorldBuildingPlacement): ExplodedInteriorPlacement {
  const [x, , z] = building.position;
  const floors: ExplodedFloorPlacement[] = building.storeys.map((storey) => {
    const y = 0.3 + storey.index * WORLD_GEOMETRY.floorGap;
    const width = Math.max(10, storey.rooms.length * WORLD_GEOMETRY.interiorRoomPitch + 3);
    const rooms: ExplodedRoomPlacement[] = storey.rooms.map((slot, index) => {
      const roomX = x + (index - (storey.rooms.length - 1) / 2) * WORLD_GEOMETRY.interiorRoomPitch;
      const roomZ = z - 1.2;
      return {
        id: slot.id,
        label: slot.label,
        floor: storey.index,
        room: {
          center: [roomX, y + 0.68, roomZ],
          size: [WORLD_GEOMETRY.interiorRoomWidth, WORLD_GEOMETRY.interiorRoomHeight, WORLD_GEOMETRY.interiorRoomDepth],
          tone: WORLD_COLOR_TOKENS.roomFloor,
        },
        door: {
          center: [roomX, y + 0.55, roomZ + 1.31],
          size: [0.9, 0.85, 0.05],
          tone: WORLD_COLOR_TOKENS.wall,
        },
        cap: {
          center: [roomX, y + 1.27, roomZ],
          size: [3.02, 0.08, 2.62],
          tone: WORLD_COLOR_TOKENS.accent,
        },
        labelAt: [roomX, y + 1.55, roomZ],
        agentAnchor: [roomX, y + 0.13, roomZ + 1.7],
      };
    });
    return {
      id: storey.id,
      label: storey.label,
      index: storey.index,
      y,
      width,
      depth: WORLD_GEOMETRY.interiorDepth,
      plate: {
        center: [x, y, z],
        size: [width, WORLD_GEOMETRY.interiorPlateHeight, WORLD_GEOMETRY.interiorDepth],
        tone: WORLD_COLOR_TOKENS.envelope,
      },
      glass: {
        center: [x, y + (WORLD_GEOMETRY.floorGap - 0.4) / 2, z],
        size: [width, WORLD_GEOMETRY.floorGap - 0.4, WORLD_GEOMETRY.interiorDepth],
        tone: WORLD_COLOR_TOKENS.border,
      },
      labelAt: [x - width / 2 + 1.2, y + 0.4, z + 4],
      rooms,
    };
  });
  const camera = interiorCameraTarget(x, z, floors.length);
  return {
    buildingId: building.id,
    floors,
    rooms: floors.flatMap((floor) => floor.rooms),
    cameraTarget: camera.target,
    cameraDistance: camera.distance,
  };
}

export function interiorRoom(interior: ExplodedInteriorPlacement, roomId: string): ExplodedRoomPlacement | undefined {
  return interior.rooms.find((room) => room.id === roomId);
}

export function worldElevatorFloors(building: WorldBuildingPlacement, options: Omit<ElevatorOptions, "viewport">): ElevatorFloor[] {
  const selectedFloor = options.selectedFloor ?? null;
  return [...building.storeys].reverse().map((storey) => ({
    buildingId: building.id,
    layerId: storey.layerId,
    floor: storey.index,
    number: storey.index + 1,
    label: storey.label,
    selected: selectedFloor === storey.index,
    occupants: storey.rooms.flatMap((room) => options.occupants?.get(room.id) ?? []),
  }));
}

export function worldElevator(building: WorldBuildingPlacement, options: ElevatorOptions): ElevatorPlacement {
  const viewport = worldViewport(options.viewport);
  return {
    buildingId: building.id,
    visible: !viewport.compact,
    left: viewport.stageWidth - WORLD_ELEVATOR.right - WORLD_ELEVATOR.width,
    top: WORLD_ELEVATOR.top,
    width: WORLD_ELEVATOR.width,
    floors: worldElevatorFloors(building, options),
    exitAction: "world",
  };
}
