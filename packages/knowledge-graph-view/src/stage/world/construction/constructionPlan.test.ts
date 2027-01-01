import { describe, expect, it } from 'vitest';
import type { SiteSignState } from '../../../viewSpec/agentWorldTypes';
import { SLOT_FOLDER, SLOT_NODE, SLOT_STATION } from '../../types';
import { planConstruction, type ConstructionInputs } from './constructionPlan';
import { courierAt, courierRoute, crateSpots, DEPOT_DOCK, DEPOT_DOOR, JIB_REST, jibAngle, sceneryFor } from './constructionModel';

const U = 40;
/** The depot and site office landmarks' anchors (WP-C1 `landmarkAnchors`), world units. */
const DEPOT = [14 * U, 0, 27.5 * U] as const;
const OFFICE = [-4 * U, 0, 24.5 * U] as const;
// Slots: 0 a district (dir:api), 1 and 2 buildings (stations), 3 a file in building 1, 4 a file in building 2,
// 5 a top-level folder the map does not show (docs), 6 a file in it.
const keys = ['dir:api', 'st:a', 'st:b', 'node:src:r::api/a.ts', 'node:src:r::api/b.ts', 'dir:docs', 'node:src:r::docs/readme.md'];
const marks = {
    slotKind: Uint8Array.from([SLOT_FOLDER, SLOT_STATION, SLOT_STATION, SLOT_NODE, SLOT_NODE, SLOT_FOLDER, SLOT_NODE]),
    parentStation: Int32Array.from([-1, -1, -1, 1, 2, -1, -1]),
};
const position = new Float32Array(keys.length * 3);
position.set([0, 0, 0], 0);
position.set([4 * U, 2 * U, 0], 3);
position.set([-4 * U, 3 * U, 0], 6);
const placement: ConstructionInputs['placement'] = {
    position,
    bounds: { min: [-10 * U, 0, -10 * U], max: [10 * U, 4 * U, 10 * U] },
    level: {
        level: 'world', ref: null, name: 'repo', total: 3, notOnMap: { stations: 0, files: 0, examples: [] },
        children: [
            { slot: 0, key: 'dir:api', folder: 'api', name: 'api', kind: 'system', form: 'box', w: 1, d: 1, h: 0, files: 2, minis: 0 },
            { slot: 1, key: 'st:a', name: 'a', kind: 'component', form: 'box', w: 3.6, d: 3.6, h: 2, files: 1, minis: 0 },
            { slot: 2, key: 'st:b', name: 'b', kind: 'component', form: 'box', w: 3.6, d: 3.6, h: 3, files: 1, minis: 0 },
        ],
    },
};

function plan(site: SiteSignState | null, extra: Partial<ConstructionInputs> = {}) {
    return planConstruction({
        site, placement, keys, marks, unit: U, lift: 1, changed: [], reviewed: true, reading: [],
        incident: { of: (slot: number) => (slot === 1 ? [2] : slot === 2 ? [1] : []) }, upload: undefined, depot: DEPOT, ...extra,
    });
}

describe('construction scenery', () => {
    it('regression: ghost buildings stand over the unread buildings while a scan is in progress', () => {
        const start = plan({ status: 'loading', filesDone: 0, filesTotal: 2 });
        expect(start.ghosts.map((b) => b.key)).toEqual(['st:a', 'st:b']);
        const half = plan({ status: 'loading', filesDone: 1, filesTotal: 2 });
        expect(half.ghosts.map((b) => b.key)).toEqual(['st:b']);
        // The read is construction: plots, flags and a crane with scaffolding on the read's front.
        expect(half.plots).toHaveLength(2);
        expect(half.flags.map((d) => [d.name, d.files])).toEqual([['api', 2]]);
        expect(half.scaffolds.map((b) => b.key)).toEqual(['st:b']);
        expect(half.cranes[0]).toMatchObject({ x: -4 + 1.8 + 0.9, z: 1.8 + 0.9 });
    });

    it('regression: a reading agent puts a crane on the building holding its file', () => {
        const reading = plan({ status: 'loading', filesDone: 0, filesTotal: 2 }, { reading: ['api/b.ts'] });
        expect(reading.scaffolds.map((b) => b.key)).toEqual(['st:b', 'st:a']);
    });

    it('regression: the construction scenery is cleared when the site is ready', () => {
        const ready = plan({ status: 'ready' });
        expect(ready.ghosts).toEqual([]);
        expect(ready.plots).toEqual([]);
        expect(ready.flags).toEqual([]);
        expect(ready.cranes).toEqual([]);
        expect(ready.scaffolds).toEqual([]);
        expect(ready.courier).toBe(false);
        // The finished city keeps its streets.
        expect(ready.streets.map(([a, b]) => [a.key, b.key])).toEqual([['st:a', 'st:b']]);
    });

    it('regression: buildings changed since the review are outlined on the finished city only', () => {
        expect(plan({ status: 'ready' }, { changed: ['api/a.ts'] }).outlines.map((b) => b.key)).toEqual(['st:a']);
        expect(plan({ status: 'ready' }, { changed: ['api/a.ts'], reviewed: false }).outlines).toEqual([]);
        expect(plan({ status: 'loading', filesDone: 0, filesTotal: 2 }, { changed: ['api/a.ts'] }).outlines).toEqual([]);
    });

    it('regression: cranes and the courier stay static under reduced motion', () => {
        expect(jibAngle(0, 2, true)).toBe(JIB_REST);
        expect(jibAngle(13.7, 2, true)).toBe(JIB_REST);
        expect(jibAngle(13.7, 2, false)).not.toBe(JIB_REST);
        const route = courierRoute(DEPOT, OFFICE, U);
        const parked = courierAt(4.2, true, route);
        expect(courierAt(9.9, true, route)).toEqual(parked);
        expect([parked.x, parked.z]).toEqual(route.to);
        expect(courierAt(0.5, false, route)).not.toEqual(parked);
    });

    it('runs the courier from the site office door to the depot door, and waits at the depot with no office', () => {
        expect(courierRoute(DEPOT, OFFICE, U)).toEqual({ from: [-4, 24.5 - 2.7], to: [14 + DEPOT_DOOR[0], 27.5 + DEPOT_DOOR[1]] });
        const alone = courierRoute(DEPOT, null, U);
        expect(alone.from).toEqual(alone.to);
    });

    it('sends the courier once every file is read, and stacks the upload queue on the dock', () => {
        expect(plan({ status: 'loading', filesDone: 2, filesTotal: 2 }).courier).toBe(true);
        expect(plan({ status: 'loading', filesDone: 1, filesTotal: 2 }).courier).toBe(false);
        expect(plan({ status: 'ready' }, { upload: { running: true, failed: false } }).crates).toBe(3);
        expect(plan({ status: 'ready' }, { upload: { running: false, failed: true } }).crates).toBe(2);
        expect(crateSpots(2, DEPOT, U)).toEqual([
            [14 + DEPOT_DOCK.x, DEPOT_DOCK.y, 27.5 + DEPOT_DOCK.z],
            [14 + DEPOT_DOCK.x + DEPOT_DOCK.pitch, DEPOT_DOCK.y, 27.5 + DEPOT_DOCK.z],
        ]);
    });

    it('regression: the courier and the crates belong to the depot landmark; no depot, neither shows', () => {
        expect(plan({ status: 'loading', filesDone: 2, filesTotal: 2 }, { depot: null }).courier).toBe(false);
        expect(plan({ status: 'ready' }, { upload: { running: true, failed: false }, depot: null }).crates).toBe(0);
    });

    it('ghosts every building on a ghost or blueprint site, and cranes every district while laying out', () => {
        expect(plan({ status: 'not-here' }).ghosts).toHaveLength(2);
        expect(plan({ status: 'stale' }).ghosts).toHaveLength(2);
        expect(plan({ status: 'layout-pending' }).cranes).toEqual([{ x: 0, z: 0, building: null }]);
        expect(sceneryFor(null).city).toBe('full');
        expect(sceneryFor({ status: 'empty' }).far).toBe(false);
    });

    it('regression: "What am I missing?" stands a named ghost per missing fundamental on an empty lot beside the finished city', () => {
        const ready = plan({ status: 'ready' }, { missing: [{ id: 'health' }, { id: 'rate' }] });
        // The row kept for them along the city's front edge, spaced like the city's buildings; never on a building.
        const round = (n: number) => Math.round(n * 100) / 100;
        expect(ready.lots.map((l) => [l.id, round(l.x), round(l.z), l.top])).toEqual([['health', -32.6, 49.8, 4.2], ['rate', -25.4, 49.8, 4.2]]);
        expect(ready.ghosts.map((b) => b.key)).toEqual(['ghost:health', 'ghost:rate']);
        expect(plan({ status: 'ready' }, { missing: [] }).lots).toEqual([]);
        // A site still being read shows its scan, not the lots.
        expect(plan({ status: 'loading', filesDone: 0, filesTotal: 2 }, { missing: [{ id: 'health' }] }).lots).toEqual([]);
        // A ghost that targets a file stands in front of the building holding it (b.ts is in building b, at x -4), as near as the row
        // goes: Idea Town is straight ahead of that one.
        const targeted = plan({ status: 'ready' }, { missing: [{ id: 'rate' }, { id: 'health', target: 'src:r::api/b.ts' }] }).lots;
        expect(round(targeted.find((l) => l.id === 'health')!.x)).toBe(-5.4);
        expect(round(targeted.find((l) => l.id === 'rate')!.x)).toBe(-32.6);
    });

    it('lays a far district for a top-level folder the map does not show', () => {
        expect(plan({ status: 'ready' }).far).toEqual([{ slot: 5, name: 'docs/', files: 1, x: expect.closeTo(-64.8, 6), z: expect.closeTo(-9.2, 6) }]);
    });
});
