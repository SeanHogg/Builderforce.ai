/**
 * The World's towns: what a host says of them, that as the World's own place rows, and the ground the camera shows of one. A host
 * names its towns and what stands in each (the `towns` capability); every town and every place in it becomes ONE row, so the
 * layers, the plates, the search and the camera treat them like any other place. The package knows no town's places itself: with no
 * towns given, none stand, and a town is the ground round the landmark its stage opens. Pure.
 */
import type { AreaLead } from '@builderforce/agent-world/stage';
import type { WorldTone } from '../scene/themeTokens';
import { hqAt } from '../stage/world/build/hqAt';
import { HQ_YARD } from '../stage/world/field/groundOnShow';
import type { WholeGround } from '../stage/world/field/overview';
import { boundsOf } from '../stage/world/field/placedSlots';
import type { HqRoomSize } from '../stage/world/hq/hqLayout';
import { placeAnchors } from '../stage/world/placeAnchors';
import { groundRectOfArea } from '../stage/world/sessions/sessionGround';
import { TOWN_IDS, TOWN_LOT, TOWN_SITES, townSize, type TownId } from '../stage/world/terrain/townSites';
import type { AgentWorldLandmark, AgentWorldRow } from './agentWorldTypes';
import { standsOnGround, type WorldSessionEntry } from './sessions/worldSessions';
import type { GroundRect } from './worldEditing';

export type { TownId };

/** A town's colour: its area's, or My account's own. */
export type TownHue = Extract<WorldTone, 'areaIdea' | 'areaMake' | 'areaRun' | 'areaMeasure' | 'areaReach' | 'account'>;

/** One place of a town: a building, in the host's words. */
export interface WorldTownPlace {
    /** The host's id: the camera flies to it by this name. */
    id: string;
    name: string;
    /** A design-system icon name: where the place is listed, and on the tile of an installed app. */
    icon: string;
    /** How many things wait there for the person. */
    needs?: number;
    /** It is no page but ground of the World itself: the city with its HQ. Pressing it flies there, and nothing is opened. */
    ground?: 'city' | undefined;
    open(): void;
}

export interface WorldTown {
    id: TownId;
    name: string;
    hue: TownHue;
    /** A design-system icon name: the one the host's menu shows the town with, on its sign. */
    icon?: string;
    needs?: number;
    places: readonly WorldTownPlace[];
    /** Who leads it: in the World wherever its work is, and beside the town while it has none. */
    lead?: AreaLead | undefined;
}

/** What a town's or a place's row carries beside its name. */
export interface TownFacts {
    town: TownId;
    hue: TownHue;
    /** A building; absent ⇒ the town itself. */
    place?: string;
    /** The place's icon, or the town's own. */
    icon?: string;
    needs: number;
    /** As its place's (`WorldTownPlace.ground`). */
    ground?: 'city';
}

/** The row of a town. */
export const townRowId = (town: TownId): string => `town:${town}`;
/** The row of a place in a town, by the host's id. */
export const townPlaceRowId = (place: string): string => `town-place:${place}`;

/** Every town followed by its places, in the order the towns stand. */
export function townRows(towns: readonly WorldTown[]): AgentWorldRow[] {
    const order = [...towns].sort((a, b) => TOWN_IDS.indexOf(a.id) - TOWN_IDS.indexOf(b.id));
    return order.flatMap(({ id: town, name, hue, icon, needs = 0, places }): AgentWorldRow[] => [
        { id: townRowId(town), title: name, landmark: 'town', town: { town, hue, needs, ...(icon && { icon }) } },
        ...places.map((place): AgentWorldRow => ({
            id: townPlaceRowId(place.id), title: place.name, detail: name, landmark: 'townPlace',
            town: { town, hue, place: place.id, icon: place.icon, needs: place.needs ?? 0, ...(place.ground && { ground: place.ground }) },
        })),
    ]);
}

/** The landmark a town stands round where the host gave no towns: the object its stage opens. */
export const TOWN_LANDMARK: Readonly<Record<string, AgentWorldLandmark>> = {
    idea: 'board', make: 'app', run: 'ops', measure: 'insights', reach: 'launch',
} satisfies Record<Exclude<TownId, 'account'>, AgentWorldLandmark>;

/** The ground shown round one landmark, design units: the object with its neighbours, not a close-up of its sign. */
const TOWN_SPAN = 18;
/** The ground shown round one building, in lots. */
const PLACE_LOTS = 2.6;
/** The ground of the city: the HQ in the middle, the nearest buildings of the code on either side of it (the design's span). */
const CITY_SPAN = 58;
export const cityGround = (places: readonly AgentWorldRow[]): GroundRect => ({ ...hqAt(places), width: CITY_SPAN, depth: CITY_SPAN });

/** The yard of the HQ, where the HQ stands now. */
export const hqYard = (places: readonly AgentWorldRow[]): GroundRect => ({ ...HQ_YARD, ...hqAt(places) });

/** The ground a town covers, where it stands now; null for a row that is no town. */
export function townStretch({ town, laid }: AgentWorldRow): GroundRect | null {
    if (!town || town.place) return null;
    const site = { ...TOWN_SITES[town.town], ...laid };
    return { x: site.x, z: site.z, ...townSize(site) };
}

/** All the ground the whole World shows: the HQ, every town that stands and every session on the ground. Null with the HQ alone. */
export function wholeGround(places: readonly AgentWorldRow[], sessions: readonly WorldSessionEntry[] = []): WholeGround | null {
    const towns = places.flatMap((row) => townStretch(row) ?? []);
    const areas = sessions.filter(standsOnGround).map(({ stand }) => groundRectOfArea(stand.area));
    if (!towns.length && !areas.length) return null;
    const parts = [hqYard(places), ...areas, ...towns];
    return { ...boundsOf(parts)!, parts };
}

/** The ground the camera shows of a town or, by the host's id, of a place in one; null when it does not stand in this World. */
export function townGround(target: string, places: readonly AgentWorldRow[], room?: HqRoomSize): GroundRect | null {
    const anchors = placeAnchors(places, 1, room);
    const own = anchors.find(({ group, rows: [row] }) => (group === 'town' && row?.town?.town === target) || (group === 'building' && row?.town?.place === target));
    const facts = own?.rows[0]?.town;
    if (facts?.ground) return cityGround(places);
    if (own && facts) {
        const site = TOWN_SITES[facts.town], [x, , z] = own.position, size = townSize(site), span = TOWN_LOT * site.scale * PLACE_LOTS;
        return own.group === 'building' ? { x, z, width: span, depth: span } : { x, z, width: Math.max(TOWN_SPAN, size.width), depth: Math.max(TOWN_SPAN, size.depth) };
    }
    const kind = Object.hasOwn(TOWN_LANDMARK, target) ? TOWN_LANDMARK[target] : undefined;
    return kind ? boundsOf(anchors.filter((anchor) => anchor.kind === kind)
        .map(({ position: [x, , z] }) => ({ x, z, width: TOWN_SPAN, depth: TOWN_SPAN }))) : null;
}
