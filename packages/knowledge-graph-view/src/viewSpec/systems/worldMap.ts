/**
 * The World from straight above, for the map in the left panel: what stands where, as shares of the map's box. Pure.
 */
import { HQ_YARD } from '../../stage/world/field/groundOnShow';
import { boundsOf } from '../../stage/world/field/placedSlots';
import { groundRectOfArea } from '../../stage/world/sessions/sessionGround';
import { TOWN_SITES, townSize, type TownId } from '../../stage/world/terrain/townSites';
import type { AgentWorldRow } from '../agentWorldTypes';
import { standsOnGround, type WorldSessions } from '../sessions/worldSessions';
import type { GroundRect } from '../worldEditing';

/** Air round what stands at the edge, as a share of the whole. */
const MARGIN = 0.08;

/** Where a mark is in the map's box, in per cent: its left and top edge, and its size. */
export interface MapBox { left: number; top: number; width: number; height: number }

export interface MapMark {
    id: string;
    name: string;
    ground: GroundRect;
}
export interface MapSession extends MapMark { hue: number; here: boolean }
export interface MapTown extends MapMark { town: TownId }

export interface WorldMap {
    ground: GroundRect;
    sessions: readonly MapSession[];
    /** Ground under sessions this person is not in. It has no name. */
    taken: readonly GroundRect[];
    towns: readonly MapTown[];
    objects: readonly MapMark[];
}

/** Everything with a place on the ground, and the stretch of ground that holds all of it. */
export function worldMapOf(places: readonly AgentWorldRow[], all: WorldSessions | undefined): WorldMap {
    const sessions = (all?.list ?? []).filter(standsOnGround).map(({ id, title, stand }): MapSession =>
        ({ id, name: title, ground: groundRectOfArea(stand.area), hue: stand.area.hue, here: id === all?.entered }));
    const taken = (all?.taken ?? []).map(groundRectOfArea);
    const towns: MapTown[] = [], objects: MapMark[] = [];
    for (const { id, title, object, town } of places) {
        if (object) objects.push({ id, name: title, ground: { x: object.x, z: object.z, width: object.width, depth: object.depth } });
        else if (town && !town.place) {
            const site = TOWN_SITES[town.town];
            towns.push({ id, name: title, town: town.town, ground: { x: site.x, z: site.z, ...townSize(site) } });
        }
    }
    const held = boundsOf([HQ_YARD, ...taken, ...[...sessions, ...towns, ...objects].map(({ ground }) => ground)])!;
    return { sessions, taken, towns, objects, ground: { ...held, width: held.width * (1 + 2 * MARGIN), depth: held.depth * (1 + 2 * MARGIN) } };
}

/** Where a stretch of ground is on a map of `ground`. */
export function mapBoxOf({ x, z, width, depth }: GroundRect, ground: GroundRect): MapBox {
    return {
        left: ((x - width / 2 - (ground.x - ground.width / 2)) / ground.width) * 100,
        top: ((z - depth / 2 - (ground.z - ground.depth / 2)) / ground.depth) * 100,
        width: (width / ground.width) * 100,
        height: (depth / ground.depth) * 100,
    };
}
