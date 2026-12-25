import { describe, expect, it } from 'vitest';
import { defaultCanvasRoomDesign, roomDesignSeats, roomLayoutDesign } from '@builderforce/creation-canvas-contract';
import { hqDesignOf } from './hqLayout';
import { hqSeats } from './hqSeats';
import { hqShell, HQ_FRONT_SHARE } from './hqShell';

describe('the HQ an empty session meets in (mockup M:1465-1474, M:1684-1708)', () => {
    it('regression: no room design draws the furnished standup room', () => {
        const hq = hqDesignOf(undefined);
        expect(hq).toEqual(defaultCanvasRoomDesign());
        const kinds = new Set(hq.furniture.map((piece) => piece.kind));
        for (const kind of ['tableRound', 'chair', 'whiteboard', 'screen', 'sofa'] as const) expect(kinds.has(kind), kind).toBe(true);
    });

    it('regression: its walls are the design\'s 2.4 — low front walls you see over, not a closed 4.2 box', () => {
        const hq = hqDesignOf(undefined);
        const shell = hqShell(hq.floor.width, hq.floor.depth, hq.wall.height);
        const back = shell.walls.find((wall) => wall.id === 'back')!;
        const front = shell.walls.find((wall) => wall.id === 'frontLeft')!;
        expect(back.size[1]).toBe(2.4);
        expect(front.size[1]).toBeCloseTo(2.4 * HQ_FRONT_SHARE);
        expect(shell.floor.size).toEqual([12, 0.1, 9]);
    });

    it('regression: an agent with nowhere to work has a seat in the empty HQ', () => {
        const hq = hqDesignOf(undefined);
        expect(hqSeats(hq, 1)).toHaveLength(roomDesignSeats(hq).length);
        expect(hqSeats(hq, 1).length).toBeGreaterThan(0);
    });

    it('a saved room design still drives the HQ', () => {
        const saved = roomLayoutDesign('boardroom');
        expect(hqDesignOf(saved)).toBe(saved);
    });
});
