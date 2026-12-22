import { describe, expect, it } from 'vitest';
import { defaultCanvasRoomDesign, roomDesignSeats, roomLayoutDesign } from '@builderforce/creation-canvas-contract';
import { HQ_BASE } from './hqLayout';
import { HQ_FLOOR_HEIGHT } from './hqShell';
import { hqSeats } from './hqSeats';

describe('hqSeats', () => {
    it('is the room design\'s own seats, scaled and stood on the HQ floor', () => {
        const design = roomLayoutDesign('boardroom');
        const seats = hqSeats(design, 2);
        const spots = roomDesignSeats(design);
        expect(seats).toHaveLength(spots.length);
        seats.forEach((seat, i) => {
            expect(seat.x).toBeCloseTo(spots[i]!.position[0] * 2);
            expect(seat.z).toBeCloseTo(spots[i]!.position[2] * 2);
            expect(seat.y).toBeCloseTo((HQ_BASE + HQ_FLOOR_HEIGHT / 2) * 2);
            expect(seat.yaw).toBe(spots[i]!.yaw);
        });
    });

    it('a room with no seated furniture has no seats', () => {
        const design = { ...defaultCanvasRoomDesign(), furniture: [] };
        expect(hqSeats(design, 2)).toEqual([]);
    });
});
