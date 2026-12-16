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
  ExplodeOptions,
  WorldBuildingPlacement,
  WorldChanges,
} from "./types.js";

/** The opacity of a floor that is not the selected one (mockup M:3602, `opacity = dim ? 0.12 : 1`). */
export const WORLD_INTERIOR_DIM = 0.12;
/** How long the floors take to stack apart when a building opens. */
export const WORLD_INTERIOR_STACK_MS = 600;

/**
 * How far an opening building's floors have stacked apart `elapsedMs` after it opened: 0 … 1, eased out (cubic) so the
 * floors fly apart and settle. Reduced motion lands at once, as does a non-finite clock; a negative clock clamps to closed.
 */
export function interiorSpread(elapsedMs: number, reducedMotion = false): number {
  if (reducedMotion || !Number.isFinite(elapsedMs)) return 1;
  const t = Math.min(1, Math.max(0, elapsedMs / WORLD_INTERIOR_STACK_MS));
  return 1 - (1 - t) ** 3;
}

/** A floor's opacity: full, or dimmed when another floor is selected. */
export function interiorFloorOpacity(floor: number, selectedFloor: number | null | undefined): number {
  return selectedFloor == null || selectedFloor === floor ? 1 : WORLD_INTERIOR_DIM;
}

export function explodeWorldBuilding(building: WorldBuildingPlacement, options: ExplodeOptions = {}): ExplodedInteriorPlacement {
  const [x, , z] = building.position;
  const spread = Math.min(1, Math.max(0, options.spread ?? 1));
  const floors: ExplodedFloorPlacement[] = building.storeys.map((storey) => {
    // Closed (spread 0) a floor sits on its own storey; open (1) it stands a floor gap above the one below.
    const closed = WORLD_GEOMETRY.districtHeight + storey.index * WORLD_GEOMETRY.storey;
    const open = 0.3 + storey.index * WORLD_GEOMETRY.floorGap;
    const y = spread === 1 ? open : closed + (open - closed) * spread;
    const opacity = interiorFloorOpacity(storey.index, options.selectedFloor);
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
          // The room's cap is in the colour of whoever changed the file last (M:3608), else the building's roof.
          tone: slot.editedBy ?? building.cap.tone,
        },
        opacity,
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
      opacity,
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

/**
 * Lines added and removed over `files` (a floor's, a whole building's: the caption's `+12 −3`); negative counts read as
 * none. The ONE sum the caption and the elevator both read.
 */
export function sumChanges(files: readonly string[], changes?: ReadonlyMap<string, WorldChanges>): WorldChanges {
  let add = 0, del = 0;
  for (const file of files) {
    const change = changes?.get(file);
    add += Math.max(0, change?.add ?? 0);
    del += Math.max(0, change?.del ?? 0);
  }
  return { add, del };
}

/** A floor's `±N` (mockup M:4150): lines added plus removed over its files; negative counts read as none. */
export function floorChanges(files: readonly string[], changes?: ReadonlyMap<string, WorldChanges>): number {
  const { add, del } = sumChanges(files, changes);
  return add + del;
}

/** Who is on a floor (the elevator's coloured dots): everyone at one of its files, in file order, each once. */
export function floorOccupants<T extends { id: string }>(files: readonly string[], occupants?: ReadonlyMap<string, readonly T[]>): T[] {
  const seen = new Set<string>();
  return files.flatMap((file) => occupants?.get(file) ?? []).filter((who) => !seen.has(who.id) && !!seen.add(who.id));
}

export function worldElevatorFloors(building: WorldBuildingPlacement, options: Omit<ElevatorOptions, "viewport">): ElevatorFloor[] {
  const selectedFloor = options.selectedFloor ?? null;
  return [...building.storeys].reverse().map((storey) => {
    const files = storey.rooms.map((room) => room.id);
    return {
      buildingId: building.id,
      layerId: storey.layerId,
      floor: storey.index,
      number: storey.index + 1,
      label: storey.label,
      selected: selectedFloor === storey.index,
      occupants: floorOccupants(files, options.occupants),
      files,
      changes: floorChanges(files, options.changes),
    };
  });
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
