import { WORLD_GEOMETRY } from "./constants.js";
import { WORLD_COLOR_TOKENS } from "./theme.js";
import type {
  WorldBounds,
  WorldBuildingPlacement,
  WorldDistrictPlacement,
  WorldModel,
  WorldRoomSlot,
  WorldStoreyPlacement,
} from "./types.js";

export interface WorldGeometryLayout {
  districts: readonly WorldDistrictPlacement[];
  buildings: readonly WorldBuildingPlacement[];
  rooms: ReadonlyMap<string, WorldRoomSlot>;
  bounds: WorldBounds;
}

const clamp = (value: number, low: number, high: number): number => Math.max(low, Math.min(high, value));

export function layoutWorldGeometry(model: WorldModel, heightFactor = 1): WorldGeometryLayout {
  const hf = clamp(heightFactor, 0, 1);
  const districts: WorldDistrictPlacement[] = [];
  const buildings: WorldBuildingPlacement[] = [];
  const rooms = new Map<string, WorldRoomSlot>();
  const districtIds = new Set<string>();
  const buildingIds = new Set<string>();
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity, maxY = 0;

  for (const district of model.districts) {
    if (districtIds.has(district.id)) throw new Error(`Duplicate world district: ${district.id}`);
    districtIds.add(district.id);
    const columns = WORLD_GEOMETRY.districtColumns;
    const rows = Math.ceil(district.buildings.length / columns);
    const width = columns * WORLD_GEOMETRY.buildingPitch + WORLD_GEOMETRY.districtPadding;
    const depth = rows * WORLD_GEOMETRY.buildingPitch + WORLD_GEOMETRY.districtPadding;
    const length = Math.hypot(district.x, district.z);
    const placed: WorldBuildingPlacement[] = [];

    district.buildings.forEach((building, index) => {
      if (buildingIds.has(building.id)) throw new Error(`Duplicate world building: ${building.id}`);
      buildingIds.add(building.id);
      const x = district.x + ((index % columns) - (columns - 1) / 2) * WORLD_GEOMETRY.buildingPitch;
      const z = district.z + (Math.floor(index / columns) - (rows - 1) / 2) * WORLD_GEOMETRY.buildingPitch;
      const distance = Math.hypot(x, z);
      const direction: readonly [number, number] = distance === 0 ? [0, 1] : [-x / distance, -z / distance];
      const storeyScale = hf * (building.heightScale ?? 1);
      const storeys: WorldStoreyPlacement[] = building.layers.map((layer, floor) => {
        const bodyHeight = WORLD_GEOMETRY.storeyBodyHeight * storeyScale;
        const y = floor * WORLD_GEOMETRY.storey * storeyScale;
        const bodyCenter: readonly [number, number, number] = [x, WORLD_GEOMETRY.districtHeight + y + bodyHeight / 2, z];
        const seamY = WORLD_GEOMETRY.districtHeight + y + WORLD_GEOMETRY.storey * storeyScale;
        const slots = layer.rooms.map((room): WorldRoomSlot => {
          if (rooms.has(room.id)) throw new Error(`Duplicate world room: ${room.id}`);
          const slot: WorldRoomSlot = {
            id: room.id,
            label: room.label,
            buildingId: building.id,
            layerId: layer.id,
            floor,
            position: [x, WORLD_GEOMETRY.districtHeight + (floor + 0.5) * WORLD_GEOMETRY.storey * storeyScale, z],
            scale: WORLD_GEOMETRY.markScale,
          };
          rooms.set(room.id, slot);
          return slot;
        });
        return {
          id: `${district.id}/${building.id}/${layer.id}`,
          buildingId: building.id,
          layerId: layer.id,
          label: layer.label,
          index: floor,
          body: {
            center: bodyCenter,
            size: [WORLD_GEOMETRY.footprint, bodyHeight, WORLD_GEOMETRY.footprint],
            tone: WORLD_COLOR_TOKENS.envelope,
          },
          seam: {
            center: [x, seamY, z],
            size: [WORLD_GEOMETRY.footprint + 0.06, WORLD_GEOMETRY.storeySeam, WORLD_GEOMETRY.footprint + 0.06],
            tone: WORLD_COLOR_TOKENS.grid,
          },
          rooms: slots,
        };
      });
      const top = building.layers.length * WORLD_GEOMETRY.storey * storeyScale;
      const placedBuilding: WorldBuildingPlacement = {
        id: building.id,
        districtId: district.id,
        label: building.label,
        position: [x, WORLD_GEOMETRY.districtHeight, z],
        footprint: WORLD_GEOMETRY.footprint,
        direction,
        door: [
          x + direction[0] * (WORLD_GEOMETRY.footprint / 2 + WORLD_GEOMETRY.doorClearance),
          0,
          z + direction[1] * (WORLD_GEOMETRY.footprint / 2 + WORLD_GEOMETRY.doorClearance),
        ],
        storeys,
        top,
        cap: {
          center: [x, WORLD_GEOMETRY.districtHeight + top + WORLD_GEOMETRY.capHeight / 2, z],
          size: [WORLD_GEOMETRY.footprint + 0.1, WORLD_GEOMETRY.capHeight, WORLD_GEOMETRY.footprint + 0.1],
          tone: WORLD_COLOR_TOKENS.accent,
        },
        labelAt: [x, WORLD_GEOMETRY.districtHeight + top + 0.45, z],
      };
      placed.push(placedBuilding);
      buildings.push(placedBuilding);
      minX = Math.min(minX, x - WORLD_GEOMETRY.footprint / 2);
      maxX = Math.max(maxX, x + WORLD_GEOMETRY.footprint / 2);
      minZ = Math.min(minZ, z - WORLD_GEOMETRY.footprint / 2);
      maxZ = Math.max(maxZ, z + WORLD_GEOMETRY.footprint / 2);
      maxY = Math.max(maxY, placedBuilding.labelAt[1]);
    });

    districts.push({
      id: district.id,
      label: district.label,
      plate: {
        center: [district.x, WORLD_GEOMETRY.districtHeight / 2, district.z],
        size: [width, WORLD_GEOMETRY.districtHeight, depth],
        tone: WORLD_COLOR_TOKENS.district,
      },
      road: {
        districtId: district.id,
        center: [district.x / 2, 0.03, district.z / 2],
        length,
        width: 2,
        height: 0.05,
        yaw: Math.atan2(district.x, district.z),
        tone: WORLD_COLOR_TOKENS.road,
      },
      labelAt: [district.x, 0.3, district.z - Math.sign(district.z) * (depth / 2 + 0.7)],
      buildingIds: placed.map((building) => building.id),
    });
    minX = Math.min(minX, district.x - width / 2, 0);
    maxX = Math.max(maxX, district.x + width / 2, 0);
    minZ = Math.min(minZ, district.z - depth / 2, 0);
    maxZ = Math.max(maxZ, district.z + depth / 2, 0);
  }

  return {
    districts,
    buildings,
    rooms,
    bounds: Number.isFinite(minX)
      ? { min: [minX, 0, minZ], max: [maxX, maxY, maxZ] }
      : { min: [0, 0, 0], max: [0, 0, 0] },
  };
}
