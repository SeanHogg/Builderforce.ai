import { describe, expect, it } from 'vitest';
import { DESIGN_LAYOUT } from '@builderforce/creation-canvas-contract';
import type { TwinModel } from '@builderforce/stage3d/models';
import type { RoomSurroundings } from '../../roomDesigner/roomDesignerTypes';
import type { AgentWorldRow } from '../../viewSpec/agentWorldTypes';
import { managedSessions } from '../../viewSpec/sessions/managedSessions.test-util';
import { placeAnchors } from './placeAnchors';
import { GREY_PAINT } from './worldFile/worldFile.test-util';
import { worldSurroundings } from './worldSurroundings';

const room = { floor: { width: 12, depth: 10 }, wall: { height: 3 } };
const places: AgentWorldRow[] = [
    { id: 'canvas:depot', title: 'Server depot', landmark: 'depot' },
    { id: 'canvas:insights', title: 'Insights', landmark: 'insights' },
    { id: 'object:plan', title: 'Launch plan', landmark: 'card' },
    { id: 'object:pay', title: 'Salaries', landmark: 'card' },
    { id: 'object:area', title: 'Research', landmark: 'frame', object: { x: 30, z: 12, width: 8, depth: 5 } as NonNullable<AgentWorldRow['object']> },
];
const around = (from: RoomSurroundings = { places }) => worldSurroundings(from, room, GREY_PAINT, 'World', (part) => `around-${part}`);
/** The named parts of the models: what stands directly in them. Each has its meshes under it. */
const partsOf = (models: readonly TwinModel[]) => models.flatMap(({ nodes }) => nodes.filter(({ parent }) => parent === 0));
const ALWAYS = ['island', 'landscape', 'board'];

describe('what stands around the office, in its real shapes', () => {
    it('is a named part for each landmark, kiosk, card and area, where the World puts it', () => {
        const { models, withheld } = around(), parts = partsOf(models);
        expect(withheld).toEqual({ unnamed: 0, privateFiles: 0, untitled: 0, others: 0, city: 0 });
        expect(new Set(parts.map(({ name }) => name))).toEqual(new Set([...ALWAYS, 'Server depot', 'Insights', 'Launch plan', 'Salaries', 'Research']));
        const depot = placeAnchors(places, 1, room).find(({ kind }) => kind === 'depot')!;
        expect(parts.find(({ name }) => name === 'Server depot')!.position).toEqual([...depot.position]);
        expect(parts.find(({ name }) => name === 'Research')!.position).toEqual([30, 0, 12]);
        for (const { size } of models) expect(Math.min(...size)).toBeGreaterThan(0);
    });

    it('regression: a private object keeps its shape and loses its name', () => {
        const { models, world, withheld } = around({ places, privateIds: new Set(['object:pay']) });
        expect(partsOf(models)).toHaveLength(partsOf(around().models).length);
        expect(withheld.unnamed).toBe(1);
        expect(JSON.stringify([models.map(({ nodes }) => nodes), world])).not.toContain('Salaries');
    });

    it('is one model with a part for each thing, and the island alone for an empty field', () => {
        const { models } = around();
        expect(models.map(({ id }) => id)).toEqual(['around-1']);
        expect(models[0]!.meshes.length).toBeGreaterThan(1);
        expect(partsOf(around({ places: [] }).models).map(({ name }) => name)).toEqual(['island', 'landscape']);
    });

    it('regression: a landmark goes out as its own model, not as one box', () => {
        const [model] = around().models, depot = model!.nodes.findIndex(({ name, parent }) => name === 'Server depot' && parent === 0);
        const meshes = model!.nodes.filter(({ parent, mesh }) => parent === depot && mesh !== undefined).map(({ mesh }) => model!.meshes[mesh!]!);
        // A box has 24 corners.
        expect(meshes.reduce((all, { positions }) => all + positions.length / 3, 0)).toBeGreaterThan(24);
    });

    it('regression: a session\'s title goes out only with who may change it, and one the person is not in not at all', () => {
        const sessions = { ...managedSessions({ 2: { canEdit: false } }), taken: [{ x: 60, y: 0, w: 8, h: 6 }] };
        const { models, world, withheld } = around({ places, sessions, layout: DESIGN_LAYOUT });
        expect(withheld).toMatchObject({ untitled: 1, others: 1 });
        expect(world.sessions.map(({ id }) => id)).toEqual(['1', '2', '3']);
        const text = JSON.stringify([models.map(({ nodes }) => nodes), world]);
        expect(text).toContain('"Plan"');
        expect(text).not.toContain('"Launch"');
    });

    it('regression: the places of moved buildings and districts go into the file, or stay out of it and are counted, as the person chose', () => {
        const moved = { 'building:app/src/pay.ts': { x: 40, z: -60, w: 1, d: 1 }, 'district:app/src': { x: 50, z: -60, w: 6, d: 6 } }, town = { 'town:make': { x: 40, z: -12, w: 18, d: 14 } };
        const layout = { ...DESIGN_LAYOUT, things: { ...moved, ...town } };
        const whole = around({ places, layout });
        expect(whole.world.layout.things).toEqual(layout.things);
        expect(whole.world.cityLeftOut).toBeUndefined();
        expect(whole.withheld.city).toBe(0);

        const without = worldSurroundings({ places, layout, withoutCity: true }, room, GREY_PAINT, 'World', (part) => `around-${part}`);
        expect(without.world.layout.things).toEqual(town);
        expect(without.world.cityLeftOut).toBe(true);
        expect(without.withheld.city).toBe(2);
        expect(JSON.stringify([without.models.map(({ nodes }) => nodes), without.world])).not.toContain('app/src');
    });

    it('regression: a creation with a 3D file of its own is named for whoever can read it, and a private one is counted only', () => {
        const model = { url: 'https://files.example/drone.glb', format: 'glb' as const, size: [1, 1, 1] as [number, number, number] };
        const drones: AgentWorldRow[] = ['Drone', 'Secret'].map((title) => ({ id: `object:${title}`, title, landmark: 'model', model }));
        const { creations, withheld } = around({ places: drones, privateIds: new Set(['object:Secret']) });
        expect(creations.map(({ row }) => row.title)).toEqual(['Drone']);
        expect(withheld).toMatchObject({ unnamed: 1, privateFiles: 1 });
    });
});
