/** The rail's mockup rules over the published rig (NAV, M:3119-3130). */
import { describe, expect, it, vi } from 'vitest';
import type { RigChrome } from './worldGraph';
import { isRailFlat, railFlat, railRig, railSetFlat, RAIL_FLAT_DEPTH, THREE_D_LEVEL } from './worldRail';

const rigOf = (extra: Partial<RigChrome> = {}): RigChrome => ({ nav: vi.fn(), heading: 0, depth: 1, ...extra });

describe('railRig', () => {
    it('is null before the rig publishes', () => {
        expect(railRig(null, { scene: null, clearSelection: vi.fn() })).toBeNull();
    });

    it('regression: − inside a building climbs out to the city (mockup exitBuilding), never dollies the interior', () => {
        const rig = rigOf({ interior: true }), climb = vi.fn();
        railRig(rig, { scene: { climb }, clearSelection: vi.fn() })!.nav('out');
        expect(climb).toHaveBeenCalledWith(0);
        expect(rig.nav).not.toHaveBeenCalled();
    });

    it('− outside a building zooms out as before', () => {
        const rig = rigOf(), climb = vi.fn();
        railRig(rig, { scene: { climb }, clearSelection: vi.fn() })!.nav('out');
        expect(rig.nav).toHaveBeenCalledWith('out');
        expect(climb).not.toHaveBeenCalled();
    });

    it('regression: reset lets go of the pick (mockup setPick(null)) and fits the view; inside a building it also climbs out', () => {
        const clearSelection = vi.fn(), climb = vi.fn();
        const rig = rigOf({ interior: true });
        railRig(rig, { scene: { climb }, clearSelection })!.nav('reset');
        expect(clearSelection).toHaveBeenCalledTimes(1);
        expect(climb).toHaveBeenCalledWith(0);
        expect(rig.nav).toHaveBeenCalledWith('reset');
    });

    it('passes north and in straight through', () => {
        const rig = rigOf();
        const nav = railRig(rig, { scene: null, clearSelection: vi.fn() })!;
        nav.nav('north');
        nav.nav('in');
        expect((rig.nav as ReturnType<typeof vi.fn>).mock.calls.map((c) => c[0])).toEqual(['north', 'in']);
    });
});

describe('regression: the Flat / 3D label follows the real flatness, not the switch', () => {
    it('reads the rig depth when there is one', () => {
        expect(isRailFlat(RAIL_FLAT_DEPTH - 0.01)).toBe(true);
        expect(isRailFlat(RAIL_FLAT_DEPTH)).toBe(false);
        expect(railFlat(rigOf({ depth: 0.1 }), { flat: false })).toBe(true);
        expect(railFlat(rigOf({ depth: 0.9 }), { flat: true })).toBe(false);
        expect(railFlat(null, { flat: true })).toBe(true);
        expect(railFlat(null, null)).toBeUndefined();
    });
});

describe('railSetFlat', () => {
    it('prefers the stage\'s own switch (the lot) and flies to the matching end of the zoom', () => {
        const lotFlat = vi.fn(), graphFlat = vi.fn(), track = vi.fn();
        const set = railSetFlat(rigOf({ setFlat: lotFlat, track }), { setFlat: graphFlat })!;
        set(true);
        expect(lotFlat).toHaveBeenCalledWith(true);
        expect(track).toHaveBeenLastCalledWith(0);
        set(false);
        expect(track).toHaveBeenLastCalledWith(THREE_D_LEVEL);
        expect(graphFlat).not.toHaveBeenCalled();
    });

    it('falls back to the knowledge view\'s switch, and is absent with neither', () => {
        const graphFlat = vi.fn();
        railSetFlat(rigOf(), { setFlat: graphFlat })!(true);
        expect(graphFlat).toHaveBeenCalledWith(true);
        expect(railSetFlat(null, null)).toBeUndefined();
    });
});
