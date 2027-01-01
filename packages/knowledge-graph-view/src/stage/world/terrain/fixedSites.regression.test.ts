/** regression: everything that always stands on the island has its own ground, for a small, a usual and a large code city. */
import { describe, expect, it } from 'vitest';
import { layoutWorldGeometry } from '@builderforce/agent-world/placement';
import { planCity } from '../../../compute/tasks/placement/cityPlan';
import { SLOT_FOLDER, SLOT_NODE } from '../../types';
import { boardPad } from '../board/boardLayout';
import { capabilityLots } from '../construction/capabilityLots';
import { FAR_SIZE, MAX_FAR } from '../construction/constructionGround';
import { farDistrictsOf } from '../construction/constructionModel';
import { KIOSK, kioskSlots } from '../kiosk/kioskLayout';
import { LANDMARK_SITES } from '../landmarks/landmarkSites';
import { LOT, lotOrigin } from '../lots/lotLayout';
import { TOWN_IDS } from './townSites';
import { fixedSites, isDryLand, type GroundRect } from './worldTerrain';

const EDGE = 1e-3;
const square = (x: number, z: number, w: number, h = w): GroundRect => ({ x: x - w / 2, y: z - h / 2, w, h });
const meet = (a: GroundRect, b: GroundRect) =>
    a.x < b.x + b.w - EDGE && b.x < a.x + a.w - EDGE && a.y < b.y + b.h - EDGE && b.y < a.y + a.h - EDGE;
const isIn = (inner: GroundRect, outer: GroundRect) =>
    inner.x >= outer.x - EDGE && inner.y >= outer.y - EDGE && inner.x + inner.w <= outer.x + outer.w + EDGE && inner.y + inner.h <= outer.y + outer.h + EDGE;
const corners = ({ x, y, w, h }: GroundRect) => [[x, y], [x + w, y], [x, y + h], [x + w, y + h]] as const;
const sitesNamed = (prefix: string) => fixedSites().filter(({ id }) => id.startsWith(prefix)).map(({ rect }) => rect);

/** A code city as the World lays it out, from how many buildings each district has. */
function cityOf(counts: readonly number[]) {
    const { scale, lots } = planCity(counts);
    return layoutWorldGeometry({ scale, districts: counts.map((count, d) => ({
        id: `d${d}`, label: `d${d}`, ...lots[d]!,
        buildings: Array.from({ length: count }, (_, b) => ({ id: `d${d}b${b}`, label: 'b', layers: [{ id: 'logic', label: 'Logic', rooms: [{ id: `d${d}b${b}r`, label: 'r' }] }] })),
    })) });
}

const CITIES: readonly (readonly [string, readonly number[]])[] = [
    ['small', [3]],
    ['usual', [6, 6, 6, 6]],
    ['large', Array.from({ length: 80 }, (_, i) => 3 + ((i * 7) % 20))],
];

describe('the ground that is always taken', () => {
    it('regression: no two reserved rectangles share ground', () => {
        const sites = fixedSites();
        expect(sites.flatMap((a, i) => sites.slice(i + 1).filter((b) => meet(a.rect, b.rect)).map((b) => `${a.id} / ${b.id}`))).toEqual([]);
    });

    it.each(CITIES)('regression: a %s city, its plots and its lots each stand on their own reserved ground', (_name, counts) => {
        const city = cityOf(counts);
        for (const { plate: { center, size } } of city.districts) {
            const plate = square(center[0], center[2], size[0], size[2]);
            expect(sitesNamed('city-').some((site) => isIn(plate, site))).toBe(true);
        }

        const buildings = city.buildings.map(({ position: [x, , z], footprint }, slot) => ({ slot, key: `st:${slot}`, x, z, top: 1, foot: footprint, files: 1, district: 0 }));
        // As many as are ever missing, one asked for in front of the last building.
        const missing = [{ id: 'health' }, { id: 'rate' }, { id: 'error' }, { id: 'backup', at: buildings.at(-1)!.x }];
        const lots = capabilityLots({ buildings }, missing).map(({ x, z, foot }) => square(x, z, foot));
        for (const lot of lots) expect(sitesNamed('lots-').some((site) => isIn(lot, site))).toBe(true);

        // More folders than there are plots for.
        const names = Array.from({ length: MAX_FAR + 2 }, (_, i) => `far${i}`);
        const keys = names.flatMap((name) => [`dir:${name}`, `node:src:r::${name}/a.ts`]);
        const far = farDistrictsOf({ keys, slotKind: keys.map((key) => (key.startsWith('dir:') ? SLOT_FOLDER : SLOT_NODE)) }, { districts: [] });
        expect(far).toHaveLength(MAX_FAR);
        const plots = far.map(({ x, z }) => square(x, z, FAR_SIZE));
        for (const plot of plots) expect(sitesNamed('far-').some((site) => isIn(plot, site))).toBe(true);

        const laid = [...lots, ...plots];
        expect(laid.some((a, i) => laid.slice(i + 1).some((b) => meet(a, b)))).toBe(false);
        for (const rect of laid) {
            for (const [x, z] of corners(rect)) expect(isDryLand(x, z)).toBe(true);
            expect(fixedSites().filter(({ id, rect: site }) => ((TOWN_IDS as readonly string[]).includes(id) || id === 'hq') && meet(site, rect))).toEqual([]);
        }
    });

    it('regression: the board, the kiosks, the landmarks and the websites\' lots stand on reserved ground', () => {
        const isReserved = (x: number, z: number, sites = fixedSites()) => sites.some(({ rect }) => isIn({ x, y: z, w: 0, h: 0 }, rect));
        const besideTheCity = fixedSites().filter(({ id }) => !id.startsWith('city-'));
        const pad = boardPad(6)!;
        const stands = [
            square(pad.x, pad.z, pad.width, pad.depth),
            // The first arc's.
            ...kioskSlots(8).map(({ x, z }) => square(x, z, KIOSK.depth)),
            ...Array.from({ length: LOT.perRow * 2 }, (_, i) => lotOrigin(i)).map(({ x, z }) => square(x, z, LOT.padWidth, LOT.padDepth)),
        ];
        for (const stand of stands) for (const [x, z] of corners(stand)) expect(isReserved(x, z, besideTheCity), `${x}, ${z}`).toBe(true);
        // The knowledge base stands in a street of the city itself.
        for (const [kind, { home: [x, z] }] of Object.entries(LANDMARK_SITES)) expect(isReserved(x, z), kind).toBe(true);
    });
});
