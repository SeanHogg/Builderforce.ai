import { describe, expect, it } from 'vitest';
import type { AgentWorldRow } from '../../viewSpec/agentWorldTypes';
import { placeAnchors } from './placeAnchors';
import { surroundingsModel, worldSurroundings } from './worldSurroundings';

const room = { floor: { width: 12, depth: 10 }, wall: { height: 3 } };
const places: AgentWorldRow[] = [
    { id: 'canvas:depot', title: 'Server depot', landmark: 'depot' },
    { id: 'canvas:insights', title: 'Insights', landmark: 'insights' },
    { id: 'object:plan', title: 'Launch plan', landmark: 'card' },
    { id: 'object:pay', title: 'Salaries', landmark: 'card' },
    { id: 'object:area', title: 'Research', landmark: 'frame', object: { x: 30, z: 12, width: 8, depth: 5 } as NonNullable<AgentWorldRow['object']> },
];

describe('what stands around the office, as boxes', () => {
    it('is a named box for each landmark, kiosk, card and area, where the World puts it', () => {
        const { boxes, unnamed } = worldSurroundings(places, room);
        expect(unnamed).toBe(0);
        expect(new Set(boxes.map(({ name }) => name))).toEqual(new Set(['Server depot', 'Insights', 'Launch plan', 'Salaries', 'Research']));
        const depot = placeAnchors(places, 1, room).find(({ kind }) => kind === 'depot')!;
        expect(boxes.find(({ name }) => name === 'Server depot')!.at).toEqual([depot.position[0], 0, depot.position[2]]);
        expect(boxes.find(({ name }) => name === 'Research')).toMatchObject({ at: [30, 0, 12], size: [8, expect.any(Number), 5] });
        for (const { size } of boxes) expect(Math.min(...size)).toBeGreaterThan(0);
    });

    it('regression: a private object keeps its box and loses its name', () => {
        const { boxes, unnamed } = worldSurroundings(places, room, new Set(['object:pay']));
        expect(boxes).toHaveLength(worldSurroundings(places, room).boxes.length);
        expect(unnamed).toBe(1);
        expect(JSON.stringify(surroundingsModel('around', 'World', boxes))).not.toContain('Salaries');
    });

    it('is one model with a part for each box, and nothing for an empty field', () => {
        const { boxes } = worldSurroundings(places, room);
        const model = surroundingsModel('around', 'World', boxes)!;
        expect(model.nodes.slice(1).map(({ name }) => name)).toEqual(boxes.map(({ name }) => name));
        expect(model.meshes).toHaveLength(1);
        expect(surroundingsModel('around', 'World', [])).toBeNull();
    });
});
