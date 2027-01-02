/**
 * The fixed things of the World a person can move in Build: the HQ, the towns, the kiosks, the landmarks, and the districts and
 * buildings of the code city, each by its id in the workspace's layout and with the ground it stands on now. Design units. Pure.
 */

import { fixedSites, type SessionAreaRect } from '@builderforce/creation-canvas-contract';
import type { Placement } from '../../types';
import type { AgentWorldRow } from '../../../viewSpec/agentWorldTypes';
import type { StageBus } from '../../anchor/stageBus';
import type { Target } from '../../interaction/affordances';
import { KIOSK } from '../kiosk/kioskLayout';
import { placeAnchors } from '../placeAnchors';
import { townStands } from '../towns/townStands';
import { thingOfRow } from './layoutRows';

export type CityGroundList = NonNullable<Placement['cityGround']>;

/** The ground of the code city on show. */
export const cityOf = ({ placement }: Pick<StageBus, 'placement'>): CityGroundList | undefined => (placement?.level?.level === 'world' ? placement.cityGround : undefined);

export interface WorldThing {
    /** `worldThingId`. */
    readonly id: string;
    readonly name: string;
    readonly rect: SessionAreaRect;
    /** The place rows that stand on it: a press on one of them is a press on the thing. */
    readonly rows: readonly string[];
    /** A building of the city: its mark on the stage, and the district it stands in. */
    readonly mark?: string;
    readonly district?: string;
}

/** The side of the ground a landmark stands on. */
const LANDMARK_SIDE = 3;
const HQ_SIDE = fixedSites().find(({ id }) => id === 'hq')?.rect.w ?? 21;

const centred = (x: number, z: number, w: number, h: number): SessionAreaRect => ({ x: x - w / 2, y: z - h / 2, w, h });

/** `city`: the ground of the code city on show; absent inside a building and with no code. */
export function worldThings(places: readonly AgentWorldRow[], city: CityGroundList = []): WorldThing[] {
    const towns = new Map(townStands(places).map((town) => [town.row.id, town]));
    const things = placeAnchors(places, 1).flatMap(({ group, rows, position: [x, , z] }): WorldThing[] => {
        const row = rows[0], id = row && thingOfRow(row);
        if (!row || !id) return [];
        const town = towns.get(row.id), side = group === 'hq' ? HQ_SIDE : group === 'kiosk' ? KIOSK.width : LANDMARK_SIDE;
        return [{
            id, name: row.title, rect: centred(x, z, town?.width ?? side, town?.depth ?? side),
            rows: [...rows.map((one) => one.id), ...(town?.buildings.map((building) => building.row.id) ?? [])],
        }];
    });
    return [...things, ...city.map(({ id, name, x, z, w, d, key, district }): WorldThing =>
        ({ id, name, rect: centred(x, z, w, d), rows: [], ...(key && { mark: key }), ...(district && { district }) }))];
}

/** The smallest of these under a point: a building and not the district it stands in. */
export function smallestAt<Thing extends { readonly rect: SessionAreaRect }>(things: readonly Thing[], { x, z }: { x: number; z: number }): Thing | null {
    let found: Thing | null = null;
    for (const thing of things) {
        const { x: left, y: top, w, h } = thing.rect;
        if (x < left || x > left + w || z < top || z > top + h) continue;
        if (!found || w * h < found.rect.w * found.rect.h) found = thing;
    }
    return found;
}

/** The thing whose walls are under the pointer. */
export const thingOn = (things: readonly WorldThing[], on: Pick<Target, 'source' | 'ref'> | null): WorldThing | null =>
    (on && things.find(({ rows, mark }) => (on.source === 'mark' ? mark === on.ref : (on.source === 'place' || on.source === 'tag') && rows.includes(on.ref)))) ?? null;

/** The thing a person presses: the one whose walls are under the pointer, else the one whose ground is. */
export const thingUnder = (things: readonly WorldThing[], on: Pick<Target, 'source' | 'ref'> | null, at: { x: number; z: number }): WorldThing | null =>
    thingOn(things, on) ?? smallestAt(things, at);
