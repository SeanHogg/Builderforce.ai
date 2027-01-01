/**
 * A website's lot (M:1131-1137, M:2767-2779), in the design's units (the layer scales them by `U`): a pad, one low building
 * per folder with a storey per file, a roof slab in the site's own colour (`siteColour`, the design's `#ff7a59` / `#5ad1c9`),
 * and the anchors its overlays attach to (`lotAnchors`). Pure, so the shapes, the colours and the Running look are tested without a canvas.
 */

import { siteColour, type SiteTone, type WorldColors } from '../../../scene/themeTokens';
import { U } from '../../../compute/tasks/placement/levelGeometry';
import type { AgentWorldRow } from '../../../viewSpec/agentWorldTypes';
import type { LotFolder, PlaceRun, WorkspaceSiteValue } from '../hq/siteContext';
import { rowsIn } from '../placeRegistry';
import { placeRows } from '../field/placedSlots';

export const LOT = {
    /** The first lot's centre and the step to the next (the design's shop-site at (27, −29), docs-site 14 along). */
    x: 27,
    z: -29,
    pitchX: 14,
    pitchZ: 12,
    perRow: 3,
    padWidth: 10.4,
    padHeight: 0.2,
    padDepth: 8,
    /** Buildings stand 3.2 apart along the lot's back half (z −0.9). */
    folderPitch: 3.2,
    buildingZ: -0.9,
    storeyFoot: 2.2,
    storeyHeight: 0.86,
    storeyPitch: 0.92,
    roofFoot: 2.3,
    roofHeight: 0.1,
    /** What fits a lot: more folders or files than this are not drawn (the sign still counts them). */
    maxFolders: 3,
    maxStoreys: 8,
    /** The sign floats above the back of the lot, clear of its buildings (M:2778). */
    sign: [-3.4, 4.4, -3.4] as const,
} as const;

/** A site whose folder tree the host has not given: one building this many storeys tall. */
export const LOT_UNKNOWN_STOREYS = 2;

export interface LotBox {
    /** Centre, lot-local. */
    at: readonly [number, number, number];
    size: readonly [number, number, number];
}

export interface LotBuilding {
    folder: string;
    files: number;
    storeys: LotBox[];
    roof: LotBox;
}

export interface LotShape {
    /** The lot's centre in the world (design units). */
    x: number;
    z: number;
    /** How much of its design size the lot stands at: 1 on its own slot, smaller when a person gave it a smaller spot. */
    scale: number;
    pad: LotBox;
    buildings: LotBuilding[];
}

/** The `index`th lot's centre: three to a row, rows stepping away from the plaza. */
export function lotOrigin(index: number): { x: number; z: number } {
    return { x: LOT.x + (index % LOT.perRow) * LOT.pitchX, z: LOT.z - Math.floor(index / LOT.perRow) * LOT.pitchZ };
}

/** The first `count` lots' centres. */
export function lotOrigins(count: number): { x: number; z: number }[] {
    return Array.from({ length: count }, (_, index) => lotOrigin(index));
}

/** Where a lot stands and how large: its slot, or the spot a person gave it. */
export interface LotStand { x: number; z: number; scale?: number }

/** A lot on a small spot is never drawn smaller than this, so it still reads as a site. */
const LOT_MIN_SCALE = 0.3;

/** Each site's stand, in the host's order: a placed one fits its pad into its own rectangle. */
export function lotStands(rows: readonly AgentWorldRow[]): LotStand[] {
    return placeRows<AgentWorldRow, LotStand>(rows, lotOrigins, ({ x, z, width, depth }) =>
        ({ x, z, scale: Math.max(LOT_MIN_SCALE, Math.min(width / LOT.padWidth, depth / LOT.padDepth)) }));
}

/** The lot's pad and buildings: one per folder (at most `maxFolders`), a storey per file (at most `maxStoreys`). */
export function lotShape(index: number, folders: readonly LotFolder[] | undefined, stand: LotStand = lotOrigin(index)): LotShape {
    const { x, z, scale = 1 } = stand;
    const tree = folders && folders.length > 0 ? folders.slice(0, LOT.maxFolders) : [{ name: '', files: LOT_UNKNOWN_STOREYS }];
    const buildings = tree.map((folder, i): LotBuilding => {
        const bx = (i - (tree.length - 1) / 2) * LOT.folderPitch;
        const count = Math.max(1, Math.min(LOT.maxStoreys, Math.trunc(folder.files)));
        const storeys = Array.from({ length: count }, (_, k): LotBox => ({
            at: [bx, LOT.padHeight + 0.45 + k * LOT.storeyPitch, LOT.buildingZ],
            size: [LOT.storeyFoot, LOT.storeyHeight, LOT.storeyFoot],
        }));
        const top = LOT.padHeight + count * LOT.storeyPitch;
        return { folder: folder.name, files: folder.files, storeys, roof: { at: [bx, top + 0.07, LOT.buildingZ], size: [LOT.roofFoot, LOT.roofHeight, LOT.roofFoot] } };
    });
    return { x, z, scale, pad: { at: [0, LOT.padHeight / 2, 0], size: [LOT.padWidth, LOT.padHeight, LOT.padDepth] }, buildings };
}

/** The roof of the `index`th site: its own colour from the per-site set, never the shared roof or accent. */
export function lotRoofColour(index: number, world: Pick<WorldColors, SiteTone>): string {
    return siteColour(index, world);
}

/** How a lot looks for its run state: lit storeys and a steady beacon while Running; a pulsing beacon while Starting; dark when stopped. */
export interface LotLook {
    running: boolean;
    /** Emissive strength of the storeys, in the site's colour. */
    glow: number;
    beacon: 'off' | 'on' | 'pulse';
}

export function lotLook(run: PlaceRun | undefined): LotLook {
    if (run === 'running') return { running: true, glow: 0.28, beacon: 'on' };
    if (run === 'starting') return { running: false, glow: 0, beacon: 'pulse' };
    return { running: false, glow: 0, beacon: 'off' };
}

/** The beacon on the lot's front corner (lot-local, design units). */
export const LOT_BEACON = { at: [LOT.padWidth / 2 - 0.6, 0.55, LOT.padDepth / 2 - 0.6] as const, radius: 0.22 } as const;

/** A point in the world, world units (design units × `U`). */
export interface WorldPoint { x: number; y: number; z: number }

/** What a lot's in-world overlays attach to (WP-F's sign, Running badge and storey labels). */
export interface LotAnchor {
    row: AgentWorldRow;
    /** The lot's slot in the per-site colour set (`siteColour(index, world)`). */
    index: number;
    /** The sign's anchor, floating above the back of the lot, clear of its buildings (M:2778). */
    sign: WorldPoint;
    /** The Running badge's anchor, above the tallest roof (what stays when the sign is too far to read). */
    badge: WorldPoint;
    /** Each known folder's storey label ("pages/ · 3") above its building's roof (M:2775). */
    folders: readonly (LotFolder & { at: WorldPoint })[];
}

/** The site-context fields a lot's overlays read: the run map and the folder trees, by place id. */
export type LotState = Pick<WorkspaceSiteValue, 'run' | 'folders'>;

const world = (x: number, y: number, z: number): WorldPoint => ({ x: x * U, y: y * U, z: z * U });

/**
 * Every website lot's overlay anchors, in the host's order of its sites: the ONE lot layout (`lotShape`) the lot meshes stand
 * on. Stable: a lot's anchors depend only on its index among the sites, its own spot and its folder tree.
 */
export function lotAnchors(places: readonly AgentWorldRow[], state: LotState = {}): LotAnchor[] {
    const rows = rowsIn(places, 'lot'), stands = lotStands(rows);
    return rows.map((row, index) => {
        const known = state.folders?.[row.id];
        const shape = lotShape(index, known, stands[index]), s = shape.scale;
        const top = Math.max(...shape.buildings.map((building) => building.roof.at[1]));
        return {
            row, index,
            sign: world(shape.x + LOT.sign[0] * s, LOT.sign[1] * s, shape.z + LOT.sign[2] * s),
            badge: world(shape.x, (top + 0.6) * s, shape.z + LOT.buildingZ * s),
            folders: known && known.length > 0
                ? shape.buildings.map((building) => ({ name: building.folder, files: building.files, at: world(shape.x + building.roof.at[0] * s, (building.roof.at[1] + 0.5) * s, shape.z + LOT.buildingZ * s) }))
                : [],
        };
    });
}
