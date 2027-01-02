import { describe, expect, it } from 'vitest';
import { placeAnchors } from '../stage/world/placeAnchors';
import type { AgentWorldLandmark, AgentWorldRow } from './agentWorldTypes';
import { TOWN_LANDMARK, townGround, townRows, type TownId } from './worldTowns';

const row = (landmark: AgentWorldLandmark): AgentWorldRow => ({ id: landmark, title: landmark, landmark });
const places = Object.values(TOWN_LANDMARK).map(row);

describe('townGround', () => {
    it.each(Object.keys(TOWN_LANDMARK) as TownId[])('%s is the ground round its landmark', (town) => {
        const ground = townGround(town, places)!;
        const anchor = placeAnchors(places, 1).find(({ kind }) => kind === TOWN_LANDMARK[town])!;
        expect([ground.x, ground.z]).toEqual([expect.closeTo(anchor.position[0], 6), expect.closeTo(anchor.position[2], 6)]);
        expect(ground.width).toBeGreaterThan(0);
        expect(ground.depth).toBeGreaterThan(0);
    });

    it('covers every landmark of its kind', () => {
        const two = [row('app'), { ...row('app'), id: 'app-2' }];
        expect(townGround('make', two)!.width + townGround('make', two)!.depth)
            .toBeGreaterThan(townGround('make', [row('app')])!.width + townGround('make', [row('app')])!.depth);
    });

    it('regression: the city\'s is round the HQ, wherever that stands, and not its tile in the town', () => {
        const rows = townRows([{ id: 'make', name: 'Make', hue: 'areaMake', places: [{ id: 'city', name: 'City', icon: 'workspace', ground: 'city', open: () => undefined }] }]);
        const ground = townGround('city', rows)!;
        expect([ground.x, ground.z]).toEqual([0, 0]);
        expect(ground.width).toBeGreaterThan(townGround('make', rows)!.width);
        expect(townGround('city', [...rows, { ...row('hq'), laid: { x: 12, z: -6 } }])).toMatchObject({ x: 12, z: -6 });
    });

    it('is null for a town whose landmark does not stand in this World', () => {
        expect(townGround('reach', [row('app')])).toBeNull();
    });
});
