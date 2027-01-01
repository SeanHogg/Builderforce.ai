import { describe, expect, it } from 'vitest';
import { boardRectToGround, groundCentreToBoard, groundToBoard, groundToBoardLength, boardToGround, FIELD_WEST } from './boardGround';
import { boundsOf, placeRows, slottedCount } from './placedSlots';
import { cardFaceSize, cardSharpness, CARD_SIZE } from '../board/cardFace';

describe('board pixels and the ground', () => {
    it('regression: positions round-trip, so a moved object is where it was left for the board, a reload and a second person', () => {
        for (const stored of [{ x: 0, y: 0 }, { x: 412.5, y: -96.25 }, { x: -1200, y: 8333.33 }, { x: 0.01, y: 99999.99 }]) {
            expect(groundToBoard(boardToGround(stored))).toEqual(stored);
            const size = { width: 260, height: 180 };
            expect(groundCentreToBoard(boardRectToGround({ ...stored, ...size }), size)).toEqual(stored);
        }
    });

    it('stands an object at its centre, east of the HQ, and reads a length back in whole pixels', () => {
        const at = boardRectToGround({ x: 0, y: 0, width: 300, height: 200 });
        expect(at.width).toBeCloseTo(3.6);
        expect(at.depth).toBeCloseTo(2.4);
        expect(at.x).toBeGreaterThan(FIELD_WEST);
        expect(groundToBoardLength(at.width)).toBe(300);
    });
});

describe('where a row stands', () => {
    const at = { x: 60, z: 4, width: 3, depth: 2 };

    it('regression: a row without a position keeps the slot it had, whatever stands on the field beside it', () => {
        const rows = [{}, { object: at }, {}];
        expect(slottedCount(rows)).toBe(2);
        const asked: number[] = [];
        const stands = placeRows<{ object?: typeof at }, string>(rows, (count) => { asked.push(count); return ['first', 'second']; }, ({ x }) => `placed ${x}`);
        expect(asked).toEqual([2]);
        expect(stands).toEqual(['first', 'placed 60', 'second']);
    });

    it('bounds every rectangle, and nothing for none', () => {
        expect(boundsOf([])).toBeNull();
        expect(boundsOf([{ x: 0, z: 0, width: 2, depth: 2 }, { x: 10, z: 4, width: 2, depth: 4 }])).toEqual({ x: 5, z: 2.5, width: 12, depth: 7 });
    });
});

describe('a card face', () => {
    it('is painted coarser as the field fills, and keeps the card’s proportions', () => {
        expect([1, 60, 61, 500].map(cardSharpness)).toEqual([1, 1, 0.5, 0.375]);
        const face = cardFaceSize({ width: CARD_SIZE.width * 2, depth: CARD_SIZE.depth });
        expect(face.width / face.height).toBeCloseTo((CARD_SIZE.width * 2) / CARD_SIZE.depth, 1);
        expect(Math.max(...Object.values(cardFaceSize({ width: 40, depth: 10 })))).toBeLessThanOrEqual(1024);
    });
});
