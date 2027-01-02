import { WORLD_GEOMETRY } from "./constants.js";
import { WORLD_COLOR_TOKENS } from "./theme.js";
import type {
  DesignToken,
  StoreyTint,
  WorldBounds,
  WorldBuildingInput,
  WorldBuildingPlacement,
  WorldCaption,
  WorldChanges,
  WorldDistrictPlacement,
  WorldLayerInput,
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

/** How many per-site colours the design system defines (`--stage-site-1..6`). */
export const WORLD_SITE_TONES = 6;

/**
 * The mockup's storey paint (M:3736-3743): a finding glows red and pulses; a storey being edited glows in its editor's
 * colour and pulses; a stale or unread building takes the blueprint tint; a storey somebody changed glows faintly in
 * their colour. Strengths are the mockup's emissive intensities (the blueprint is its `lerp(BLUEPRINT, 0.6)`).
 */
export const STOREY_TINT = { finding: 0.45, editing: 0.28, blueprint: 0.6, edited: 0.12 } as const;

const clamp = (value: number, low: number, high: number): number => Math.max(low, Math.min(high, value));

/** The `index`th site's colour token (0-based, wrapping): a building's roof cap, a website lot's roof. */
export function worldSiteToken(index: number): DesignToken {
  const whole = Number.isFinite(index) ? Math.trunc(index) : 0;
  return `--stage-site-${(((whole % WORLD_SITE_TONES) + WORLD_SITE_TONES) % WORLD_SITE_TONES) + 1}`;
}

/** One storey's tint, or none: finding, then a live edit, then the blueprint state, then the last editor. */
export function storeyTint(layer: Pick<WorldLayerInput, "editedBy" | "editing" | "finding">, blueprint = false): StoreyTint | undefined {
  if (layer.finding) return { tone: WORLD_COLOR_TOKENS.danger, strength: STOREY_TINT.finding, pulse: true };
  if (layer.editing && layer.editedBy) return { tone: layer.editedBy, strength: STOREY_TINT.editing, pulse: true };
  if (blueprint) return { tone: WORLD_COLOR_TOKENS.accent, strength: STOREY_TINT.blueprint, pulse: false };
  if (layer.editedBy) return { tone: layer.editedBy, strength: STOREY_TINT.edited, pulse: false };
  return undefined;
}

/** A building's caption: `orders`, or `orders +12 −3` once it has changes (mockup M:3591-3593). */
export function buildingCaption(label: string, changes?: WorldChanges): WorldCaption {
  const add = Math.max(0, Math.round(changes?.add ?? 0));
  const del = Math.max(0, Math.round(changes?.del ?? 0));
  return { label, add, del, text: add + del ? `${label} +${add} −${del}` : label };
}

/** The roof cap's tone: the last editor's colour when known, else the building's site colour. */
export function roofTone(building: Pick<WorldBuildingInput, "editedBy" | "site">, districtIndex: number): DesignToken {
  return building.editedBy ?? worldSiteToken(building.site ?? districtIndex);
}

/** The design's sizes with the districts and buildings drawn at `scale`. */
function sizesAt(scale: number): Readonly<Record<keyof typeof WORLD_GEOMETRY, number>> {
  const { buildingPitch, districtPadding, footprint, doorClearance, storey, storeyBodyHeight, storeySeam, capHeight } = WORLD_GEOMETRY;
  return scale === 1 ? WORLD_GEOMETRY : {
    ...WORLD_GEOMETRY,
    buildingPitch: buildingPitch * scale, districtPadding: districtPadding * scale, footprint: footprint * scale, doorClearance: doorClearance * scale,
    storey: storey * scale, storeyBodyHeight: storeyBodyHeight * scale, storeySeam: storeySeam * scale, capHeight: capHeight * scale,
  };
}

export function layoutWorldGeometry(model: WorldModel, heightFactor = 1): WorldGeometryLayout {
  const sizes = sizesAt(model.scale ?? 1);
  const hf = clamp(heightFactor, 0, 1);
  const districts: WorldDistrictPlacement[] = [];
  const buildings: WorldBuildingPlacement[] = [];
  const rooms = new Map<string, WorldRoomSlot>();
  const districtIds = new Set<string>();
  const buildingIds = new Set<string>();
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity, maxY = 0;

  model.districts.forEach((district, districtIndex) => {
    if (districtIds.has(district.id)) throw new Error(`Duplicate world district: ${district.id}`);
    districtIds.add(district.id);
    const columns = district.columns ?? sizes.districtColumns;
    const rows = Math.ceil(district.buildings.length / columns);
    const width = columns * sizes.buildingPitch + sizes.districtPadding;
    const depth = rows * sizes.buildingPitch + sizes.districtPadding;
    const length = Math.hypot(district.x, district.z);
    const placed: WorldBuildingPlacement[] = [];

    district.buildings.forEach((building, index) => {
      if (buildingIds.has(building.id)) throw new Error(`Duplicate world building: ${building.id}`);
      buildingIds.add(building.id);
      const [x, z] = building.at ?? [
        district.x + ((index % columns) - (columns - 1) / 2) * sizes.buildingPitch,
        district.z + (Math.floor(index / columns) - (rows - 1) / 2) * sizes.buildingPitch,
      ];
      const distance = Math.hypot(x, z);
      const direction: readonly [number, number] = distance === 0 ? [0, 1] : [-x / distance, -z / distance];
      const storeyScale = hf * (building.heightScale ?? 1);
      const storeys: WorldStoreyPlacement[] = building.layers.map((layer, floor) => {
        const pitch = sizes.storey * storeyScale;
        const bodyHeight = sizes.storeyBodyHeight * storeyScale;
        const y = floor * pitch;
        // The mockup centres each body in its storey (M:3582), so the seams above and below meet it with no slit.
        const bodyCenter: readonly [number, number, number] = [x, sizes.districtHeight + y + pitch / 2, z];
        const seamY = sizes.districtHeight + y + pitch;
        const slots = layer.rooms.map((room): WorldRoomSlot => {
          if (rooms.has(room.id)) throw new Error(`Duplicate world room: ${room.id}`);
          const slot: WorldRoomSlot = {
            id: room.id,
            label: room.label,
            buildingId: building.id,
            layerId: layer.id,
            floor,
            position: [x, sizes.districtHeight + (floor + 0.5) * pitch, z],
            scale: sizes.markScale,
            ...(room.editedBy ? { editedBy: room.editedBy } : {}),
          };
          rooms.set(room.id, slot);
          return slot;
        });
        const tint = storeyTint(layer, building.blueprint);
        return {
          id: `${district.id}/${building.id}/${layer.id}`,
          buildingId: building.id,
          layerId: layer.id,
          label: layer.label,
          index: floor,
          body: {
            center: bodyCenter,
            size: [sizes.footprint, bodyHeight, sizes.footprint],
            tone: WORLD_COLOR_TOKENS.envelope,
          },
          seam: {
            center: [x, seamY, z],
            size: [sizes.footprint + 0.06, sizes.storeySeam, sizes.footprint + 0.06],
            tone: WORLD_COLOR_TOKENS.grid,
          },
          outline: WORLD_COLOR_TOKENS.border,
          ...(tint ? { tint } : {}),
          rooms: slots,
        };
      });
      const top = building.layers.length * sizes.storey * storeyScale;
      const placedBuilding: WorldBuildingPlacement = {
        id: building.id,
        districtId: district.id,
        label: building.label,
        position: [x, sizes.districtHeight, z],
        footprint: sizes.footprint,
        direction,
        door: [
          x + direction[0] * (sizes.footprint / 2 + sizes.doorClearance),
          0,
          z + direction[1] * (sizes.footprint / 2 + sizes.doorClearance),
        ],
        storeys,
        top,
        cap: {
          center: [x, sizes.districtHeight + top + sizes.capHeight / 2, z],
          size: [sizes.footprint + 0.1, sizes.capHeight, sizes.footprint + 0.1],
          tone: roofTone(building, districtIndex),
        },
        caption: buildingCaption(building.label, building.changes),
        labelAt: [x, sizes.districtHeight + top + 0.45, z],
      };
      placed.push(placedBuilding);
      buildings.push(placedBuilding);
      minX = Math.min(minX, x - sizes.footprint / 2);
      maxX = Math.max(maxX, x + sizes.footprint / 2);
      minZ = Math.min(minZ, z - sizes.footprint / 2);
      maxZ = Math.max(maxZ, z + sizes.footprint / 2);
      maxY = Math.max(maxY, placedBuilding.labelAt[1]);
    });

    districts.push({
      id: district.id,
      label: district.label,
      plate: {
        center: [district.x, sizes.districtHeight / 2, district.z],
        size: [width, sizes.districtHeight, depth],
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
  });

  return {
    districts,
    buildings,
    rooms,
    bounds: Number.isFinite(minX)
      ? { min: [minX, 0, minZ], max: [maxX, maxY, maxZ] }
      : { min: [0, 0, 0], max: [0, 0, 0] },
  };
}
