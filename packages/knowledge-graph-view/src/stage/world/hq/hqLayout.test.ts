import { describe, expect, it } from 'vitest';
import { defaultCanvasRoomDesign } from '@builderforce/creation-canvas-contract';
import { HQ_DOOR_GAP, HQ_FRONT_SHARE, hqShell } from './hqShell';
import { HQ_BASE, HQ_CAPTION_RISE, hqCaptionAt } from './hqLayout';

describe('the HQ shell', () => {
    it('builds three full walls and two low front walls either side of the door gap', () => {
        const shell = hqShell(14, 10.4, 4.2);
        expect(shell.walls.map((wall) => wall.id)).toEqual(['back', 'left', 'right', 'frontLeft', 'frontRight']);
        const left = shell.walls.find((wall) => wall.id === 'frontLeft')!;
        const right = shell.walls.find((wall) => wall.id === 'frontRight')!;
        expect(left.size[1]).toBeCloseTo(4.2 * HQ_FRONT_SHARE);
        expect(right.at[0] - right.size[0] / 2 - (left.at[0] + left.size[0] / 2)).toBeCloseTo(HQ_DOOR_GAP);
        expect(shell.floor.size).toEqual([14, 0.1, 10.4]);
        expect(shell.floorTop).toBeCloseTo(0.05);
    });

    it('leaves the front open when the room is narrower than the door', () => {
        expect(hqShell(3, 6, 2.4).walls.map((wall) => wall.id)).toEqual(['back', 'left', 'right']);
    });
});

describe('the HQ caption', () => {
    it('pins over the middle of the back wall, above the walls of the room design', () => {
        expect(hqCaptionAt({ floor: { depth: 10 }, wall: { height: 4 } })).toEqual([0, HQ_BASE + 4 + HQ_CAPTION_RISE, -5]);
        const standUp = defaultCanvasRoomDesign();
        const [, y, z] = hqCaptionAt(standUp);
        expect(y).toBeGreaterThan(standUp.wall.height);
        expect(z).toBeCloseTo(-standUp.floor.depth / 2);
    });
});
