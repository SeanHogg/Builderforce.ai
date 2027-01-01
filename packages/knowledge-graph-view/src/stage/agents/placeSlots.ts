/**
 * Where an agent at work on a world place stands (mockup `targetFor`, M:1874-1882): at the place's door, on the plaza side,
 * facing the place's centre; agents sharing a door spread along it (`crowdPositions` with the slot's `look`). The places are
 * the ONE place layout (`placeAnchors`: landmarks, HQ, board, kiosks), the board's cards (`cardSlots`) and the website lots (`lotOrigins`), each where a person put it first (`placeRows`), so there is no
 * second position table. Pure.
 */

import type { SlotPosition } from '@builderforce/agent-world/stage';
import type { AgentWorldRow } from '../../viewSpec/agentWorldTypes';
import type { PlaceAnchor } from '../world/placeAnchors';
import { lotOrigins } from '../world/lots/lotLayout';
import { placeRows } from '../world/field/placedSlots';
import { cardSlots } from '../world/board/boardLayout';
import { rowsIn, type PlaceGroup } from '../world/placeRegistry';

/**
 * How far a place's door stands from its centre toward the plaza, in mockup units: a kiosk's front, a landmark's plinth, the
 * board's pad, a card's front edge (half `BOARD.cardDepth` and half the gap to the next row, so it never lands on that
 * card), a lot's pad edge (`LOT.padDepth` / 2 and a step). The HQ's door is its front wall.
 */
export const PLACE_DOOR_REACH: Readonly<Record<PlaceGroup, number>> = { kiosk: 2.2, landmark: 3.2, board: 3, card: 1.7, hq: 5, lot: 5, frame: 1.5, ink: 1.5, town: 2, building: 2 };

/** A place's ground centre and the rows (focus ids) it stands for, world units. */
export interface PlaceSpot {
    readonly group: PlaceGroup;
    readonly rows: readonly string[];
    readonly x: number;
    readonly z: number;
}

/**
 * Every place an agent can work at: the anchors' places, then each board card where the board lays it (`cardSlots`, the
 * layout `BoardLayer` draws the cards on; mockup M:1174 `place: 'card:…'`), then each website lot at its own origin.
 */
export function placeSpots(anchors: readonly Pick<PlaceAnchor, 'group' | 'rows' | 'position'>[], places: readonly AgentWorldRow[], unit: number): PlaceSpot[] {
    const spots: PlaceSpot[] = anchors.map((anchor) => ({ group: anchor.group, rows: anchor.rows.map((row) => row.id), x: anchor.position[0], z: anchor.position[2] }));
    const stand = (group: PlaceGroup, slotsFor: (count: number) => { x: number; z: number }[]): void => {
        const rows = rowsIn(places, group);
        placeRows(rows, slotsFor, ({ x, z }) => ({ x, z })).forEach(({ x, z }, i) => spots.push({ group, rows: [rows[i]!.id], x: x * unit, z: z * unit }));
    };
    stand('card', cardSlots);
    stand('lot', lotOrigins);
    return spots;
}

/** A place's door: `reach` from its centre toward the plaza's centre (a place at the centre opens to +z, the plaza's front). */
export function placeDoor(spot: Pick<PlaceSpot, 'x' | 'z'>, reach: number): { x: number; z: number } {
    const length = Math.hypot(spot.x, spot.z);
    // A place on (or nearer than its reach to) the centre: its door would cross the centre, so it opens to +z.
    if (length <= reach) return { x: spot.x, z: spot.z + reach };
    return { x: spot.x - (spot.x / length) * reach, z: spot.z - (spot.z / length) * reach };
}

/**
 * One slot per focused place row, at its place's door and facing the place. Rows of one place share its door (the crowd
 * spreads them along it). A focus no place stands for gets no slot here.
 */
export function placeSlots(spots: readonly PlaceSpot[], focused: ReadonlySet<string>, unit: number, y = 0): SlotPosition[] {
    const slots: SlotPosition[] = [];
    const taken = new Set<string>();
    for (const spot of spots) {
        const rows = spot.rows.filter((id) => focused.has(id) && !taken.has(id));
        if (!rows.length) continue;
        const door = placeDoor(spot, PLACE_DOOR_REACH[spot.group] * unit);
        for (const id of rows) {
            taken.add(id);
            slots.push({ id, x: door.x, y, z: door.z, look: { x: spot.x, z: spot.z } });
        }
    }
    return slots;
}
