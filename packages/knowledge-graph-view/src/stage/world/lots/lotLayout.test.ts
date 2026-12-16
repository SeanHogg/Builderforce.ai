import { describe, expect, it } from 'vitest';
import { WORLD_TOKENS, type WorldColors } from '../../../scene/themeTokens';
import { U } from '../../../compute/tasks/placement/levelGeometry';
import { placeRunOf } from '../hq/siteContext';
import { LOT, LOT_UNKNOWN_STOREYS, lotAnchors, lotLook, lotOrigin, lotRoofColour, lotShape } from './lotLayout';

/** A world reading where every tone resolves to its own name, so a colour says which token it came from. */
const WORLD = Object.fromEntries(Object.keys(WORLD_TOKENS).map((tone) => [tone, `tone:${tone}`])) as WorldColors;

describe('a website lot', () => {
    it('stands the design lots: shop-site at (27, −29), the next 14 along, a fourth on the row behind', () => {
        expect(lotOrigin(0)).toEqual({ x: 27, z: -29 });
        expect(lotOrigin(1)).toEqual({ x: 41, z: -29 });
        expect(lotOrigin(3)).toEqual({ x: 27, z: -41 });
    });

    it('raises one building per folder with a storey per file, roofed above its top storey', () => {
        const shape = lotShape(0, [{ name: 'pages', files: 3 }, { name: 'styles', files: 1 }, { name: 'scripts', files: 2 }]);
        expect(shape.buildings.map((b) => [b.folder, b.storeys.length])).toEqual([['pages', 3], ['styles', 1], ['scripts', 2]]);
        expect(shape.buildings.map((b) => b.roof.at[0])).toEqual([-LOT.folderPitch, 0, LOT.folderPitch]);
        const pages = shape.buildings[0]!;
        expect(pages.roof.at[1]).toBeCloseTo(LOT.padHeight + 3 * LOT.storeyPitch + 0.07);
        expect(pages.storeys.every((s) => s.at[1] < pages.roof.at[1])).toBe(true);
        expect(shape.pad.size).toEqual([LOT.padWidth, LOT.padHeight, LOT.padDepth]);
    });

    it('caps what one lot draws, and stands one building for a site whose folders are unknown', () => {
        const big = lotShape(0, Array.from({ length: 6 }, (_, i) => ({ name: `f${i}`, files: 40 })));
        expect(big.buildings).toHaveLength(LOT.maxFolders);
        expect(big.buildings.every((b) => b.storeys.length === LOT.maxStoreys)).toBe(true);
        const unknown = lotShape(0, undefined);
        expect(unknown.buildings).toHaveLength(1);
        expect(unknown.buildings[0]!.storeys).toHaveLength(LOT_UNKNOWN_STOREYS);
        expect(lotShape(0, [{ name: 'empty', files: 0 }]).buildings[0]!.storeys).toHaveLength(1);
    });

    it('regression: each lot is roofed in its own site colour, not the shared roof or accent (the warm orange roofs)', () => {
        expect(lotRoofColour(0, WORLD)).toBe('tone:site1');
        expect(lotRoofColour(1, WORLD)).toBe('tone:site2');
        expect(lotRoofColour(0, WORLD)).not.toBe(lotRoofColour(1, WORLD));
        expect(lotRoofColour(6, WORLD)).toBe('tone:site1');
        for (let i = 0; i < 6; i++) expect([WORLD.roof, WORLD.worldFocus]).not.toContain(lotRoofColour(i, WORLD));
    });

    it('regression: a running site glows with a steady beacon, a starting one pulses, a stopped one is dark', () => {
        expect(lotLook('running')).toEqual({ running: true, glow: expect.any(Number), beacon: 'on' });
        expect(lotLook('running').glow).toBeGreaterThan(0);
        expect(lotLook('starting')).toEqual({ running: false, glow: 0, beacon: 'pulse' });
        expect(lotLook(undefined)).toEqual({ running: false, glow: 0, beacon: 'off' });
    });

    it('regression: the picked place runs while its object panel says it runs, and only then', () => {
        expect(placeRunOf('object:s', { running: true })).toEqual({ 'object:s': 'running' });
        expect(placeRunOf('object:s', { running: false, starting: true })).toEqual({ 'object:s': 'starting' });
        expect(placeRunOf('object:s', { running: false })).toBeUndefined();
        expect(placeRunOf(undefined, { running: true })).toBeUndefined();
        expect(placeRunOf('object:s', undefined)).toBeUndefined();
    });
});

describe('lot anchors', () => {
    const places = [
        { id: 'object:shop', title: 'shop-site', landmark: 'site' as const },
        { id: 'object:card', title: 'PRD', landmark: 'card' as const },
        { id: 'object:docs', title: 'docs-site', landmark: 'site' as const },
    ];

    it('gives every website lot its sign anchor above the back of its lot, in world units, in the host order', () => {
        const anchors = lotAnchors(places);
        expect(anchors.map((a) => [a.row.id, a.index])).toEqual([['object:shop', 0], ['object:docs', 1]]);
        expect(anchors[0]!.sign).toEqual({ x: (27 + LOT.sign[0]) * U, y: LOT.sign[1] * U, z: (-29 + LOT.sign[2]) * U });
        expect(anchors[1]!.row.title).toBe('docs-site');
        expect(anchors[0]!.folders).toEqual([]);
    });

    it('puts the Running badge above the tallest roof and a storey label over each known folder, from the same lot shape', () => {
        const folders = { 'object:shop': [{ name: 'pages', files: 3 }, { name: 'styles', files: 1 }] };
        const [shop] = lotAnchors(places, { folders });
        const shape = lotShape(0, folders['object:shop']);
        const tallest = Math.max(...shape.buildings.map((b) => b.roof.at[1]));
        expect(shop!.badge.y).toBeCloseTo((tallest + 0.6) * U);
        expect(shop!.folders.map((f) => [f.name, f.files])).toEqual([['pages', 3], ['styles', 1]]);
        expect(shop!.folders[0]!.at.x).toBeCloseTo((27 + shape.buildings[0]!.roof.at[0]) * U);
        expect(shop!.folders[0]!.at.y).toBeGreaterThan(shop!.folders[1]!.at.y);
    });

    it('is stable: the same places give the same anchors, and a card added elsewhere moves no lot', () => {
        expect(lotAnchors(places)).toEqual(lotAnchors(places));
        const more = [{ id: 'object:new', title: 'New', landmark: 'card' as const }, ...places];
        expect(lotAnchors(more).map((a) => a.sign)).toEqual(lotAnchors(places).map((a) => a.sign));
    });
});
