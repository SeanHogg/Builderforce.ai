/** The parts a World file is made of: the arrangement as it is recorded, and the shapes as they are put in. */
import { describe, expect, it } from 'vitest';
import { KG_TOKENS, WORLD_TOKENS } from '../../../scene/themeTokens';
import { managedSessions } from '../../../viewSpec/sessions/managedSessions.test-util';
import { object } from '../build/buildHand.test-util';
import { fieldObjects } from '../field/fieldObjects';
import { LANDMARK_KINDS } from '../landmarks/landmarkSites';
import { landmarkTones } from '../landmarks/landmarkTones';
import type { Solid } from '../solids/solidModel';
import { LANDMARK_FIGURES, roadPart } from './landmarkFigures';
import { ModelBuilder } from './modelBuilder';
import { addObjects } from './objectFigures';
import { rowsInWorld } from './rowsInWorld';
import { fileOf, GREY_PAINT, KIOSK, MAIL, PLAN, worldHere } from './worldFile.test-util';

describe('the arrangement as it is recorded', () => {
    it('regression: says where every town, kiosk, session and object stands, by its id', () => {
        const file = fileOf(worldHere());
        expect(Object.keys(file.stands).sort()).toEqual(['hq:main', KIOSK, 'town:make'].sort());
        expect(Object.keys(file.objects).sort()).toEqual([MAIL, PLAN].sort());
        expect(file.sessions.map(({ id }) => id)).toEqual(['1', '2', '3']);
        expect(file.sessions[2]!.area).toEqual({ off: true });
        expect(file.names).toMatchObject({ 'town:make': 'Make', [KIOSK]: 'Insights', [PLAN]: 'Launch plan', 1: 'Plan' });
    });

    it('regression: has no name of a private row, nor the title of a session the person may not change', () => {
        const { names } = fileOf(worldHere({ privateIds: new Set([PLAN, 'canvas:insights']), sessions: managedSessions({ 2: { canEdit: false } }) }));
        expect(Object.keys(names)).toEqual(expect.arrayContaining([MAIL, '1']));
        for (const id of [PLAN, KIOSK, '2']) expect(names).not.toHaveProperty([id]);
    });

    it('has the HQ once, whether the host names it or not', () => {
        const hq = { id: 'my-hq', title: 'Our office', landmark: 'hq' as const };
        expect(rowsInWorld({ places: [] }).map(({ id }) => id)).toEqual(['hq']);
        expect(rowsInWorld({ places: [hq] })).toEqual([hq]);
    });
});

describe('the shapes of a World file', () => {
    const box = (tone: 'a' | 'b', more: Partial<Solid<'a' | 'b'>> = {}): Solid<'a' | 'b'> => ({ shape: 'box', x: 0, y: 0, z: 0, w: 1, h: 1, d: 1, tone, ...more });
    const tones = { a: '#ff0000', b: '#00ff00' };
    const built = (fill: (builder: ModelBuilder) => void) => { const builder = new ModelBuilder('m', 'M'); fill(builder); return builder.model(); };

    it('regression: what takes the light is one mesh, each colour of light one more, and equal shapes are in the file once', () => {
        const solids = [box('a'), box('b', { x: 2 }), box('a', { x: 4, unlit: true }), box('a', { x: 6, unlit: true })];
        const model = built((builder) => { for (const x of [0, 10]) builder.solids(builder.node(`at ${x}`, { at: [x, 0, 0] }), solids, tones, undefined, 'thing'); builder.covers(12, 1); })!;
        expect(model.meshes).toHaveLength(2);
        expect(model.materials).toHaveLength(2);
        expect(model.nodes.filter(({ mesh }) => mesh !== undefined)).toHaveLength(4);
        expect(model.meshes[0]!.colors).toBeDefined();
        expect(model.materials[1]!.emissive).toEqual([1, 0, 0]);
        expect(model.size).toEqual([24, 1, 24]);
    });

    it('has no model where nothing was put in, and paints on the ground face up', () => {
        expect(built((builder) => { builder.node('empty'); })).toBeNull();
        const model = built((builder) => builder.ribbons(builder.node('line'), { positions: [0, 0, 0, 1, 0, 0, 0, 0, 1], tones: [1, 0, 0, 1, 1, 0, 0, 1, 1, 0, 0, 0.5], index: [0, 1, 2] }))!;
        expect([...model.meshes[0]!.indices!]).toEqual([0, 2, 1]);
        expect(model.materials[0]!.alpha).toBe('BLEND');
    });

    it.each(LANDMARK_KINDS)('regression: %s has its whole model, in the landmarks\' tones', (kind) => {
        const { solids, parts = [] } = LANDMARK_FIGURES[kind], palette = landmarkTones(KG_TOKENS as never, WORLD_TOKENS as never);
        expect(solids.length).toBeGreaterThan(1);
        for (const { tone } of [...solids, ...parts, roadPart({ length: 4 } as never)]) expect(Object.hasOwn(palette, tone), tone).toBe(true);
        for (const { at, yaw } of parts) {
            expect(at.length).toBeGreaterThan(0);
            expect(at.flat().every(Number.isFinite)).toBe(true);
            if (yaw) expect(yaw).toHaveLength(at.length);
        }
    });

    it('regression: many objects of one kind are one model, shown where each stands', () => {
        const meshesOf = (count: number) => {
            const rows = Array.from({ length: count }, (_, i) => object(`object:${i}`, `O ${i}`, i * 5, 0, { kind: 'chat' }));
            return built((builder) => addObjects([...fieldObjects(rows).values()], GREY_PAINT.world, ({ row }) => row.title, () => builder))!;
        };
        const one = meshesOf(1), ten = meshesOf(10);
        expect(ten.meshes).toHaveLength(one.meshes.length);
        expect(ten.nodes.filter(({ parent }) => parent === 0).map(({ name, position }) => [name, position[0]]).at(-1)).toEqual(['O 9', 45]);
    });
});
