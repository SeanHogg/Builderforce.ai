import { describe, expect, it } from 'vitest';
import type { AgentWorldRow } from '../../viewSpec/agentWorldTypes';
import { placeAnchors } from '../world/placeAnchors';
import { lotOrigin } from '../world/lots/lotLayout';
import { cardSlots } from '../world/board/boardLayout';
import { PLACE_DOOR_REACH, placeDoor, placeSlots, placeSpots } from './placeSlots';

const places: AgentWorldRow[] = [
    { id: 'canvas:chat', title: 'Chat', landmark: 'hq' },
    { id: 'object:app-1', title: 'Angular 19', landmark: 'app' },
    { id: 'canvas:terminal', title: 'Terminal', landmark: 'terminal' },
    { id: 'object:shop', title: 'Shop', landmark: 'site' },
];
const unit = 2;
const spots = placeSpots(placeAnchors(places, unit), places, unit);

describe('placeDoor', () => {
    it('stands `reach` from the place toward the plaza centre', () => {
        expect(placeDoor({ x: 0, z: 10 }, 2)).toEqual({ x: 0, z: 8 });
        expect(placeDoor({ x: -6, z: 0 }, 1)).toEqual({ x: -5, z: 0 });
    });

    it('a place at (or within its reach of) the centre opens to +z', () => {
        expect(placeDoor({ x: 0, z: 0 }, 3)).toEqual({ x: 0, z: 3 });
        expect(placeDoor({ x: 0, z: 1 }, 3)).toEqual({ x: 0, z: 4 });
    });
});

describe('placeSpots', () => {
    it('stands for every anchored place and each website lot at its own origin', () => {
        const ids = spots.flatMap((spot) => spot.rows);
        expect(ids).toEqual(expect.arrayContaining(['canvas:chat', 'object:app-1', 'canvas:terminal', 'object:shop']));
        const lot = spots.find((spot) => spot.rows.includes('object:shop'))!;
        expect(lot).toMatchObject({ group: 'lot', x: lotOrigin(0).x * unit, z: lotOrigin(0).z * unit });
    });
});

describe('placeSlots (mockup M:1874-1882)', () => {
    it('regression: a focused kiosk gets a slot at its door, facing the kiosk, not at the plaza centre', () => {
        const kiosk = spots.find((spot) => spot.rows.includes('object:app-1'))!;
        const [slot] = placeSlots(spots, new Set(['object:app-1']), unit);
        const door = placeDoor(kiosk, PLACE_DOOR_REACH.kiosk * unit);
        expect(slot).toEqual({ id: 'object:app-1', x: door.x, y: 0, z: door.z, look: { x: kiosk.x, z: kiosk.z } });
        expect(Math.hypot(slot!.x, slot!.z)).toBeGreaterThan(0);
    });

    it('gives each focused place one slot and nothing for a focus no place stands for', () => {
        const slots = placeSlots(spots, new Set(['canvas:terminal', 'object:shop', 'src/a.ts']), unit, 0.5);
        expect(slots.map((slot) => slot.id).sort()).toEqual(['canvas:terminal', 'object:shop']);
        for (const slot of slots) expect(slot.y).toBe(0.5);
    });

    it('regression: a focused board card gets a slot at that card (where BoardLayer lays it), not at the board centre', () => {
        const board: AgentWorldRow[] = [{ id: 'canvas:board', title: 'Board', landmark: 'board' },
            { id: 'card:brief', title: 'Brief', landmark: 'card' }, { id: 'card:prd', title: 'PRD', landmark: 'card' }];
        const cardSpots = placeSpots(placeAnchors(board, unit), board, unit);
        const prd = cardSlots(2)[1]!;
        const spot = cardSpots.find((s) => s.rows.includes('card:prd'))!;
        expect(spot).toMatchObject({ group: 'card', x: prd.x * unit, z: prd.z * unit });
        const [slot] = placeSlots(cardSpots, new Set(['card:prd']), unit);
        const door = placeDoor(spot, PLACE_DOOR_REACH.card * unit);
        expect(slot).toMatchObject({ id: 'card:prd', x: door.x, z: door.z, look: { x: prd.x * unit, z: prd.z * unit } });
        // The two cards stand apart: each card's agent goes to its own card.
        const brief = cardSpots.find((s) => s.rows.includes('card:brief'))!;
        expect(brief.x).not.toBe(spot.x);
    });

    it('regression: an agent at work on an object somebody placed stands past that object\'s edge, not inside it', () => {
        const placed: AgentWorldRow[] = [{ id: 'object:big', title: 'Big', landmark: 'card', object: { x: 40, z: 0, width: 12, depth: 6 } }];
        const [slot] = placeSlots(placeSpots(placeAnchors(placed, unit), placed, unit), new Set(['object:big']), unit);
        expect(slot!.x / unit).toBeLessThan(40 - 6);
        expect(slot!.x / unit).toBeGreaterThan(40 - 8);
        expect(slot!.look).toEqual({ x: 40 * unit, z: 0 });
    });

    /** Where the agent at work on an object placed like this stands, design units. */
    const doorOf = (object: NonNullable<AgentWorldRow['object']>, centre?: { x: number; z: number }) => {
        const placed: AgentWorldRow[] = [{ id: 'object:it', title: 'It', landmark: 'card', object }];
        const [slot] = placeSlots(placeSpots(placeAnchors(placed, unit), placed, unit), new Set(['object:it']), unit, 0, centre);
        return { x: slot!.x / unit, z: slot!.z / unit };
    };

    it('regression: on a diagonal the agent stands clear of the object\'s corner', () => {
        const door = doorOf({ x: 30, z: 30, width: 10, depth: 10 });
        expect(door.x).toBeCloseTo(24.3);
        expect(door.z).toBeCloseTo(24.3);
    });

    it('regression: off either side of a long object the agent is one step from its edge', () => {
        expect(doorOf({ x: 0, z: 40, width: 20, depth: 4 }).z).toBeCloseTo(40 - 2 - 0.7);
        expect(doorOf({ x: 40, z: 0, width: 20, depth: 4 }).x).toBeCloseTo(40 - 10 - 0.7);
    });

    it('an object over the plaza\'s centre opens to +z, past its edge', () => {
        for (const x of [0, 2]) {
            const door = doorOf({ x, z: 0, width: 10, depth: 6 });
            expect(door.x).toBeCloseTo(x);
            expect(door.z).toBeCloseTo(3.7);
        }
    });

    it('regression: doors face the HQ where it was moved to, and its own still opens to +z', () => {
        const hq = { x: 60 * unit, z: 0 };
        expect(doorOf({ x: 40, z: 0, width: 4, depth: 4 }, hq).x).toBeCloseTo(40 + 2 + 0.7);
        expect(placeDoor({ x: 40, z: 0 }, 2, { x: 60, z: 0 })).toEqual({ x: 42, z: 0 });
        const moved: AgentWorldRow[] = [{ id: 'canvas:chat', title: 'Chat', landmark: 'hq', laid: { x: 60, z: 0 } }];
        const [own] = placeSlots(placeSpots(placeAnchors(moved, unit), moved, unit), new Set(['canvas:chat']), unit, 0, hq);
        expect(own).toMatchObject({ x: hq.x, z: PLACE_DOOR_REACH.hq * unit });
    });

    it('nothing focused ⇒ no slots', () => {
        expect(placeSlots(spots, new Set(), unit)).toEqual([]);
    });
});
