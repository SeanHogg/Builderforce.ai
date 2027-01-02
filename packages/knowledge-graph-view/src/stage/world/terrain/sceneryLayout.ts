/**
 * The scenery as it is drawn now: the island's own (`sceneryPlan.ts`) as people left it, the roads between the towns (`sceneryRoads.ts`)
 * and what people put down themselves, without what would stand on a session's ground, beside a place or on a town, and as much of it
 * as the device can draw. Each part is asked for by itself, so a change to one leaves the others as they are. Design units. Pure.
 */

import { DESIGN_LAYOUT, type FixedSite, type SceneryChange, type WorldLayout } from '@builderforce/creation-canvas-contract';
import { decorationSolids } from '../build/decorations';
import { devicePower, type WorldDevice } from '../worldQuality';
import type { ScenerySolid } from './sceneryPieces';
import { isOn, sceneryPlan, type SceneryPiece } from './sceneryPlan';
import { townRect, townRoads, type TownSites } from './sceneryRoads';
import { TOWN_SITES } from './townSites';
import type { GroundRect } from './worldTerrain';

/** `light`: the roads, the beach and a few trees. `off`: bare ground. */
export type SceneryLevel = 'full' | 'light' | 'off';

const LEVEL_OF = { full: 'full', modest: 'light', low: 'off' } as const;

/** How much scenery a device gets. */
export const sceneryLevel = (device: Omit<WorldDevice, 'reducedMotion'>): SceneryLevel => LEVEL_OF[devicePower(device)];

/** A light World has one pine in so many. */
const LIGHT_EVERY = 4;
/** Ground a piece keeps to what it may not stand on. */
const PIECE_ROOM = 0.6;

const isFree = (solids: readonly Pick<ScenerySolid, 'x' | 'z'>[], rects: readonly GroundRect[]): boolean => !solids.some(({ x, z }) => isOn(x, z, rects, PIECE_ROOM));
/** The ground that hides a piece of the island's own, as Build asks before it is put there; undefined where it is drawn. */
export const hiddenBy = (solids: readonly Pick<ScenerySolid, 'x' | 'z'>[], clear: readonly GroundRect[]): GroundRect | undefined => clear.find((rect) => !isFree(solids, [rect]));
const solidsOf = (pieces: readonly SceneryPiece[]): ScenerySolid[] => pieces.flatMap(({ solids }) => solids);

/** What stands on the World now. */
export interface SceneryGround {
    /** The ground round each place: nothing grows there. */
    places?: readonly GroundRect[] | undefined;
    /** Where the towns stand now; absent, where the design has them. */
    towns?: TownSites | undefined;
    /** The always-taken ground as people laid it, which the roads go round; absent, as it was designed. */
    sites?: readonly FixedSite[] | undefined;
    /** What people moved and took away of the scenery, and what they put down themselves. */
    layout?: Pick<WorldLayout, 'scenery' | 'decor'> | undefined;
}

/** All the ground the island's own pieces leave free. */
export const clearGround = (taken: readonly GroundRect[], { places = [], towns = TOWN_SITES }: Pick<SceneryGround, 'places' | 'towns'>): readonly GroundRect[] =>
    [...taken, ...places, ...Object.values(towns).map(townRect)];

/** A piece as people left it: where they carried it, or null once they took it away. */
function asLeft(piece: SceneryPiece, change: SceneryChange | undefined): SceneryPiece | null {
    if (!change) return piece;
    if ('off' in change) return null;
    const { dx, dz } = change;
    return { ...piece, x: piece.x + dx, z: piece.z + dz, solids: piece.solids.map((solid) => ({ ...solid, x: solid.x + dx, z: solid.z + dz })) };
}

/**
 * The island's own pieces that stand, each with its name. Nothing at all stands on `taken`, the sessions' areas. A piece somebody moved
 * is asked about where it stands now, so it is on show even when something covers the place it grew in.
 */
export function islandPieces(
    level: SceneryLevel, taken: readonly GroundRect[], { places, towns, layout = DESIGN_LAYOUT }: Pick<SceneryGround, 'places' | 'towns' | 'layout'>,
): SceneryPiece[] {
    if (level === 'off') return [];
    const plan = sceneryPlan(), clear = clearGround(taken, { places, towns });
    // A tree somebody moved is drawn however few the device gets: they look for it.
    const trees = level === 'full' ? plan.pines : plan.pines.filter(({ id }, i) => i % LIGHT_EVERY === 0 || layout.scenery[id]);
    return [...plan.beach, ...trees].flatMap((piece) => asLeft(piece, layout.scenery[piece.id]) ?? []).filter(({ solids }) => isFree(solids, clear));
}

export const islandSolids = (...asked: Parameters<typeof islandPieces>): ScenerySolid[] => solidsOf(islandPieces(...asked));

export const roadSolids = (level: SceneryLevel, taken: readonly GroundRect[], { towns = TOWN_SITES, sites }: Pick<SceneryGround, 'towns' | 'sites'>): ScenerySolid[] =>
    (level === 'off' ? [] : solidsOf(townRoads(towns, taken, sites)));

/** What a person put down stands wherever they put it, on every device. */
export const decorSolids = (decor: WorldLayout['decor'] = {}): ScenerySolid[] => Object.entries(decor).flatMap(([id, piece]) => decorationSolids(id, piece));

/** The tufts, the pebbles and the light on the water. */
export function detailSolids(level: SceneryLevel, taken: readonly GroundRect[], places: readonly GroundRect[] = []): ScenerySolid[] {
    if (level !== 'full') return [];
    const clear = [...taken, ...places];
    return sceneryPlan().details.filter((solid) => isFree([solid], clear));
}

/** Everything on the open ground at this level. */
export const sceneryLayout = (level: SceneryLevel, taken: readonly GroundRect[] = [], ground: SceneryGround = {}): ScenerySolid[] => [
    ...roadSolids(level, taken, ground), ...islandSolids(level, taken, ground), ...decorSolids(ground.layout?.decor), ...detailSolids(level, taken, ground.places),
];
