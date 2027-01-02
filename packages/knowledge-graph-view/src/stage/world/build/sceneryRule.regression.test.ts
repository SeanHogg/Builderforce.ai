/** regression: Build and the scenery ask one rule. A spot the outline shows as free is a spot the piece is drawn at, and any other says why. */
import { describe, expect, it } from 'vitest';
import { DECORATION_KINDS, DESIGN_LAYOUT, patchedLayout, type WorldLayoutPatch } from '@builderforce/creation-canvas-contract';
import type { AgentWorldRow } from '../../../viewSpec/agentWorldTypes';
import { areaOf, managedSessions } from '../../../viewSpec/sessions/managedSessions.test-util';
import { placeAnchors } from '../placeAnchors';
import { clearGround, decorSolids, islandPieces } from '../terrain/sceneryLayout';
import { sceneryPlan } from '../terrain/sceneryPlan';
import { placeRooms } from '../terrain/useSceneryGround';
import { withAdvice } from './buildCheck';
import { pieceGrab, sceneryGrab } from './buildGrabs';
import { COPY, GROUND, buildTool, handOf } from './buildHand.test-util';
import { rowsAsLaid } from './layoutRows';
import { paintGrab } from './paintGrab';

/** Session 1 is on the ground, and where session 2 would be stands a kiosk somebody moved there. */
function world() {
    const all = managedSessions(), sessions = { ...all, list: all.list.filter(({ id }) => id === '1') };
    const layout = { ...DESIGN_LAYOUT, things: { 'kiosk:app': { ...GROUND.two, w: 3.6, d: 3.6 } } };
    const rows: AgentWorldRow[] = [{ id: 'app', title: 'App', landmark: 'app' }], places = [...rowsAsLaid(rows, layout)];
    const taken = [areaOf(all, '1')], rooms = placeRooms(placeAnchors(places)), tool = buildTool('landscape');
    const hand = handOf({ tool, sessions, places, layout, clear: clearGround(taken, { places: rooms }) });
    const drawnWith = (patch: WorldLayoutPatch) => islandPieces('full', taken, { places: rooms, layout: patchedLayout(layout, patch) });
    return { hand, tool, drawnWith };
}

const { pines, beach } = sceneryPlan(), pineAt = pines[0]!;
const named = (id: string) => beach.find((piece) => piece.id === id)!;

describe('the island\'s own pieces', () => {
    it('regression: every spot the outline accepts is a spot the scenery draws the piece at', () => {
        const { hand, tool, drawnWith } = world(), lost: string[] = [];
        let accepted = 0, refused = 0;
        for (const piece of [pineAt, named('palm:0'), named('rocks:0'), named('parasol:0'), named('boat:2')]) {
            const grab = sceneryGrab(hand, piece);
            for (let x = -54; x <= 54; x += 6) for (let z = -18; z <= 78; z += 6) {
                const dx = x - piece.x, dz = z - piece.z;
                if (grab.at(dx, dz).reason !== null) { refused += 1; continue; }
                accepted += 1;
                grab.drop(dx, dz);
                if (!drawnWith(tool.change.mock.lastCall![0]).some(({ id }) => id === piece.id)) lost.push(`${piece.id} at ${x}, ${z}`);
            }
        }
        expect(lost).toEqual([]);
        expect(accepted).toBeGreaterThan(0);
        expect(refused).toBeGreaterThan(0);
    });

    it('regression: where it would be hidden it is refused in the words for that ground, dragged or taken in hand by its name', () => {
        const { hand } = world(), { one, two } = GROUND;
        for (const grab of [sceneryGrab(hand, pineAt), pieceGrab(hand, { part: 'scenery', id: pineAt.id }, pines)!]) {
            const at = (x: number, z: number) => grab.at(x - pineAt.x, z - pineAt.z).reason;
            expect(at(one.x, one.z)).toBe('Overlaps Plan');
            // Beside the kiosk's walls, on the ground that is kept free round it.
            expect(at(two.x + 3, two.z)).toBe('Overlaps the kiosks');
            expect(at(two.x + 4.5, two.z)).toBeNull();
        }
    });
});

it('regression: what a person puts down is drawn wherever the outline accepts it, in a session too', () => {
    const { hand, tool } = world(), { one } = GROUND;
    for (const kind of DECORATION_KINDS) {
        const grab = paintGrab(hand, kind);
        expect(grab.at(one.x, one.z).reason).toBeNull();
        grab.drop(one.x, one.z);
        expect(decorSolids({ 'd-1': tool.add.mock.lastCall![0] }).length).toBeGreaterThan(0);
    }
});

describe('the advice with a refusal', () => {
    it('regression: a boat is sent to open water, and what stands on land to green ground', () => {
        const { hand } = world(), boat = sceneryGrab(hand, named('boat:2')), ashore = boat.at(0, -20).reason;
        expect(boat.at(0, 0).reason).toBeNull();
        expect(withAdvice(ashore!, boat.needs!, COPY)).toBe('A boat stays on the water. Choose open water.');
        const pine = sceneryGrab(hand, pineAt), afloat = pine.at(named('boat:2').x - pineAt.x, named('boat:2').z - pineAt.z).reason;
        expect(withAdvice(afloat!, pine.needs!, COPY)).toBe('Too close to the water. Choose green ground.');
    });

    it('regression: the pier goes nowhere, and is given no ground to choose', () => {
        const pier = sceneryGrab(world().hand, named('pier:0'));
        for (const [dx, dz] of [[0, 0], [1, 0], [0, -20]] as const) expect(withAdvice(pier.at(dx, dz).reason!, pier.needs!, COPY)).toBe('The pier stays at the beach');
    });
});
