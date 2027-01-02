/** regression: the scenery is drawn as people left it, and a moved town's road goes round what stands in between. */
import type { ReactNode } from 'react';
import { renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { DESIGN_LAYOUT, fixedSites, sitesAsLaid, type WorldLayout } from '@builderforce/creation-canvas-contract';
import { WorkspaceSiteContext, type WorkspaceSiteValue } from '../hq/siteContext';
import { groupSolids } from '../solids/solidModel';
import { islandPieces, sceneryLayout } from './sceneryLayout';
import { isOn, sceneryPlan } from './sceneryPlan';
import { TOWN_SITES, townSize } from './townSites';
import { useScenery } from './useSceneryGround';

const { pines } = sceneryPlan(), tree = pines[1]!, far = pines[pines.length - 1]!;
const toFar = { dx: far.x - tree.x, dz: far.z - tree.z };
const left = (scenery: WorldLayout['scenery'], decor: WorldLayout['decor'] = {}) => ({ layout: { scenery, decor } });
const round = ({ x, z }: { x: number; z: number }) => ({ x: x - 1, y: z - 1, w: 2, h: 2 });
const byId = (...asked: Parameters<typeof islandPieces>) => new Map(islandPieces(...asked).map((piece) => [piece.id, piece]));

describe('a piece of scenery somebody moved or took away', () => {
    it('regression: a moved tree stands whole at its new place, a removed one is gone, and the rest stays', () => {
        const before = byId('full', [], {}), after = byId('full', [], left({ [tree.id]: toFar, [pines[2]!.id]: { off: true } }));
        expect(after.get(tree.id)!.solids).toEqual(tree.solids.map((solid) => ({ ...solid, x: solid.x + toFar.dx, z: solid.z + toFar.dz })));
        expect(after.has(pines[2]!.id)).toBe(false);
        expect(after.size).toBe(before.size - 1);
        for (const [id, piece] of after) if (id !== tree.id) expect(piece).toBe(before.get(id));
    });

    it('regression: what it is moved off no longer hides it, and taken ground it is moved onto does', () => {
        expect(byId('full', [round(tree)], {}).has(tree.id)).toBe(false);
        expect(byId('full', [round(tree)], left({ [tree.id]: toFar })).has(tree.id)).toBe(true);
        expect(byId('full', [round(far)], left({ [tree.id]: toFar })).has(tree.id)).toBe(false);
    });

    it('regression: a device that gets few trees still draws the one that was moved', () => {
        expect(byId('light', [], {}).has(tree.id)).toBe(false);
        expect(byId('light', [], left({ [tree.id]: toFar })).has(tree.id)).toBe(true);
    });

    it('regression: moved pieces, things put down and a road with bends are no draw more', () => {
        const keys = (solids: ReturnType<typeof sceneryLayout>) => new Set(groupSolids(solids).map(({ key }) => key));
        const ground = {
            ...left({ [tree.id]: toFar }, { 'd-1': { kind: 'pine', x: 0, z: 20 }, 'd-2': { kind: 'water', x: 4, z: 20 } }),
            towns: { ...TOWN_SITES, run: { ...TOWN_SITES.run, x: 85, z: 5 } },
        };
        const drawn = keys(sceneryLayout('full'));
        for (const key of keys(sceneryLayout('full', [], ground))) expect(drawn).toContain(key);
    });
});

it('regression: the road of a moved town crosses neither the HQ, the city nor another town', () => {
    const at = { x: 85, z: 5 }, { width: w, depth: d } = townSize(TOWN_SITES.run);
    const sites = sitesAsLaid(fixedSites(), { things: { 'town:run': { ...at, w, d } } });
    const dashes = sceneryLayout('full', [], { sites, towns: { ...TOWN_SITES, run: { ...TOWN_SITES.run, ...at } } }).filter(({ tone }) => tone === 'townRoadDash');
    expect(dashes.some(({ x }) => x > 60)).toBe(true);
    // A road starts under the plates of its own two towns.
    const others = sites.filter(({ id }) => !['make', 'run', 'reach', 'measure', 'account'].includes(id)).map(({ rect }) => rect);
    expect(dashes.filter(({ x, z }) => isOn(x, z, others, 0))).toEqual([]);
});

it('regression: ground that is the same object is not read again, and another one that says the same lays nothing again', () => {
    const places: WorkspaceSiteValue['places'] = [];
    let layout: WorldLayout = { ...DESIGN_LAYOUT, scenery: { [tree.id]: toFar } };
    const wrapper = ({ children }: { children: ReactNode }) => (
        <WorkspaceSiteContext.Provider value={{ places, build: { layout } } as unknown as WorkspaceSiteValue}>{children}</WorkspaceSiteContext.Provider>
    );
    const { result, rerender } = renderHook(() => useScenery('full'), { wrapper });
    const before = result.current, read = vi.spyOn(JSON, 'stringify');
    try {
        rerender();
        expect(read).not.toHaveBeenCalled();
        layout = { ...layout, scenery: { [tree.id]: { ...toFar } } };
        rerender();
        expect(read).toHaveBeenCalled();
    } finally {
        read.mockRestore();
    }
    expect(result.current).toBe(before);
});

it('regression: a tree that is moved while Build is open is drawn there at once, and nothing else is laid again', () => {
    let layout: WorldLayout = DESIGN_LAYOUT;
    const wrapper = ({ children }: { children: ReactNode }) => (
        <WorkspaceSiteContext.Provider value={{ places: [], build: { layout } } as unknown as WorkspaceSiteValue}>{children}</WorkspaceSiteContext.Provider>
    );
    const { result, rerender } = renderHook(() => useScenery('full'), { wrapper });
    const before = result.current;
    layout = { ...DESIGN_LAYOUT, scenery: { [tree.id]: toFar } };
    rerender();
    const after = new Set(result.current);
    expect(result.current).toHaveLength(before.length);
    // The same solids, all but the tree's own.
    expect(before.filter((solid) => !after.has(solid))).toEqual(tree.solids);
});
