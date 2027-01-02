import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { mulberry32 } from '@builderforce/code/hash';
import { U } from '../../../compute/tasks/placement/levelGeometry';
import { solidMatrix } from '../solids/solidModel';
import { shoreDistance } from './coastline';
import { sceneryLayout } from './sceneryLayout';
import { boat, palm, parasol, pier, pine } from './sceneryPieces';
import { isOn, sceneryPlan } from './sceneryPlan';
import { meadowLine } from './shoreBands';
import { TOWN_SITES } from './townSites';
import { placeRooms, townsAsLaid } from './useSceneryGround';
import { fixedSites } from './worldTerrain';

const towns = fixedSites().filter(({ site }) => site === 'town' || site === 'city').map(({ rect }) => rect);

describe('a piece of scenery', () => {
    it('a pine is a shadow, a trunk and three tiers, each narrower than the one under it, in one of two palettes', () => {
        const palettes = new Set<string>();
        for (let seed = 1; seed <= 12; seed += 1) {
            const tiers = pine(4, -3, 1, mulberry32(seed)).filter(({ shape }) => shape === 'cone');
            expect(tiers).toHaveLength(3);
            expect(tiers[0]!.w).toBeGreaterThan(tiers[1]!.w);
            expect(tiers[1]!.w).toBeGreaterThan(tiers[2]!.w);
            expect(tiers[2]!.y).toBeGreaterThan(tiers[0]!.y);
            palettes.add(tiers.map(({ tone }) => tone).join());
        }
        expect(palettes.size).toBe(2);
    });

    it('regression: a part that leans stays round the middle the design gives it', () => {
        // The palm's trunk: its middle is half its height up, straight over the spot, however it leans.
        const trunk = palm(10, 20, 2).find(({ tone }) => tone === 'palmBark')!;
        const middle = new Vector3().applyMatrix4(solidMatrix(trunk));
        expect(trunk.tilt).toBeDefined();
        expect(middle.x).toBeCloseTo(10, 5);
        expect(middle.y).toBeCloseTo(3, 5);
        expect(middle.z).toBeCloseTo(20, 5);
    });

    it('a boat has two sails, a parasol a lounger, and the pier runs out to sea', () => {
        expect(boat(0, 0).filter(({ shape }) => shape === 'cone')).toHaveLength(2);
        expect(parasol(0, 0, 'parasolRed').some(({ tone }) => tone === 'lounger')).toBe(true);
        const planks = pier(0, 60).filter(({ shape }) => shape === 'box').map(({ z }) => z);
        expect(Math.min(...planks)).toBeCloseTo(60, 5);
        expect(Math.max(...planks)).toBeGreaterThan(69);
    });
});

describe('where the scenery stands', () => {
    const { pines, beach, details } = sceneryPlan(), pieces = [...pines, ...beach];

    it('every piece has a name of its own, and the plan is made once', () => {
        expect(new Set(pieces.map(({ id }) => id)).size).toBe(pieces.length);
        expect(sceneryPlan().pines).toBe(pines);
    });

    it('regression: nothing stands on a town or in the city, and the plaza stays open', () => {
        expect(pieces.filter(({ x, z }) => isOn(x, z, towns, 0)).map(({ id }) => id)).toEqual([]);
        expect(details.filter(({ x, z }) => isOn(x, z, towns, 0))).toEqual([]);
        for (const { x, z } of pieces) expect(Math.hypot(x, z)).toBeGreaterThan(12);
    });

    it('regression: the pines stand in the wood, behind the meadow; the palms and the rest on the beach, the boats off it', () => {
        expect(pines.length).toBeGreaterThan(80);
        for (const { x, z } of pines) expect(z).toBeLessThan(meadowLine(x) + 2);
        const of = (kind: string) => beach.filter(({ id }) => id.startsWith(`${kind}:`));
        for (const kind of ['palm', 'rocks', 'parasol', 'boat', 'pier']) expect(of(kind).length, kind).toBeGreaterThan(0);
        for (const { x, z } of of('palm')) expect(shoreDistance(x, z)).toBeGreaterThan(0);
        for (const { x, z } of of('boat')) expect(shoreDistance(x, z)).toBeLessThan(0);
    });

    it('a modest device gets fewer trees and no small things, a weak one bare ground', () => {
        const trunks = (level: 'full' | 'light') => sceneryLayout(level).filter(({ tone }) => tone === 'bark').length;
        expect(trunks('light')).toBeGreaterThan(0);
        expect(trunks('light')).toBeLessThan(trunks('full') / 3);
        expect(sceneryLayout('light').some(({ tone }) => tone === 'tuft' || tone === 'glint')).toBe(false);
        expect(sceneryLayout('off')).toEqual([]);
    });
});

describe('what the scenery leaves free', () => {
    it('the ground round a kiosk and a landmark, in design units, and not round a town\'s building', () => {
        const at = (group: 'kiosk' | 'landmark' | 'building', x: number, z: number) => ({ group, position: [x * U, 0, z * U] as [number, number, number] });
        const rooms = placeRooms([at('kiosk', 10, 20), at('landmark', -5, 0), at('building', 40, 30)]);
        expect(rooms).toHaveLength(2);
        const [{ x, y, w, h }] = rooms as [typeof rooms[number]];
        expect([x + w / 2, y + h / 2].map((value) => Math.round(value * 1000) / 1000)).toEqual([10, 20]);
    });

    it('regression: a town that was moved has its ground and its road where it stands now', () => {
        const laid = { x: -85, z: 20 }, moved = townsAsLaid([{ town: { town: 'run' }, laid }] as unknown as Parameters<typeof townsAsLaid>[0]);
        expect(moved.run).toEqual({ ...TOWN_SITES.run, ...laid });
        expect(moved.make).toEqual(TOWN_SITES.make);
        expect(townsAsLaid([])).toEqual(TOWN_SITES);
        const ground = { x: laid.x - 10, y: laid.z - 5, w: 20, h: 10 };
        expect(sceneryLayout('full', [], { towns: moved }).filter(({ tone, x, z }) => tone === 'bark' && isOn(x, z, [ground], 0))).toEqual([]);
        // Its road goes west of Make Town now.
        const roadsWest = (towns?: typeof moved) => sceneryLayout('full', [], towns && { towns }).filter(({ tone, x }) => tone === 'townRoad' && x < -58);
        expect(roadsWest()).toEqual([]);
        expect(roadsWest(moved).length).toBeGreaterThan(0);
    });
});
