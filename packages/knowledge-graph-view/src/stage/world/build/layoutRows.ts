/**
 * The workspace's World layout (`WorldLayout`) as what the World reads: each place row says where people put it (`laid`), and the code
 * city gets its moves (`CityMoves`). One stamp, so the layer that draws a place, its sign, the crowd at it and the flight to it
 * cannot stand it in two spots. Pure.
 */

import { HQ_THING, worldThingId, type WorldLayout, type WorldThingKind } from '@builderforce/creation-canvas-contract';
import type { CityMoves } from '../../../compute/tasks/placement/request';
import type { AgentWorldRow } from '../../../viewSpec/agentWorldTypes';
import { LANDMARK_SITES, isLandmarkKind } from '../landmarks/landmarkSites';
import { placeEntryOf } from '../placeRegistry';

type Things = Pick<WorldLayout, 'things'>;

/** The thing of the layout a row stands on; null for a row whose place is not the layout's (an object, a building of a town). */
export function thingOfRow(row: AgentWorldRow): string | null {
    // A person placed it on a board: the board keeps where it stands.
    if (row.object) return null;
    const { group } = placeEntryOf(row);
    if (group === 'hq') return HQ_THING;
    if (group === 'town') return row.town ? worldThingId('town', row.town.town) : null;
    if (group === 'kiosk') return worldThingId('kiosk', row.id);
    if (group !== 'landmark' || !isLandmarkKind(row.landmark)) return null;
    // A place is one landmark for all its rows; a creation has its own.
    return worldThingId('landmark', LANDMARK_SITES[row.landmark].perRow ? `${row.landmark}:${row.id}` : row.landmark);
}

/** The rows with where people put them. The same rows when nobody moved anything. */
export function rowsAsLaid(places: readonly AgentWorldRow[], layout: Things | undefined): readonly AgentWorldRow[] {
    const things = layout?.things;
    if (!things || !Object.keys(things).length) return places;
    let moved = false;
    const rows = places.map((row) => {
        const id = thingOfRow(row), spot = id === null ? undefined : things[id];
        if (!spot) return row;
        moved = true;
        return { ...row, laid: { x: spot.x, z: spot.z } };
    });
    return moved ? rows : places;
}

/** A district's or a building's thing: its own id in its repository, so two repositories never move each other's. */
export const cityThingId = (kind: Extract<WorldThingKind, 'district' | 'building'>, rootId: string, id: string): string => worldThingId(kind, `${rootId}/${id}`);

/** What people moved of the city of one repository, for the placement worker; undefined when it stands as it is planned. */
export function cityMoves(layout: Things | undefined, rootId: string): CityMoves | undefined {
    if (!layout) return undefined;
    const hq = layout.things[HQ_THING];
    const of = (kind: 'district' | 'building'): CityMoves['districts'] => {
        const own = cityThingId(kind, rootId, '');
        return Object.keys(layout.things).filter((id) => id.startsWith(own)).sort().map((id) => [id.slice(own.length), [layout.things[id]!.x, layout.things[id]!.z]] as const);
    };
    const districts = of('district'), buildings = of('building');
    if (!hq && !districts.length && !buildings.length) return undefined;
    return { ...(hq ? { hq: [hq.x, hq.z] as const } : {}), districts, buildings };
}
