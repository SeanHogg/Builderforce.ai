import { describe, expect, it } from 'vitest';
import * as easel from './WhiteboardEasel';
import { BACK_LEG, BOARD, ENVELOPE, FRONT_LEGS, LEG, MARKER, NOTES, NOTE_SIZE, TRAY } from './WhiteboardEasel';

/** A leg may sink a hair into the ground where its foot is cut at an angle. */
const GROUND_SINK = 0.05;
const halfW = ENVELOPE.width / 2, halfD = ENVELOPE.depth / 2;

function expectInside(name: string, [x0, x1]: [number, number], [y0, y1]: [number, number], [z0, z1]: [number, number]) {
    expect(x0, `${name} x`).toBeGreaterThanOrEqual(-halfW);
    expect(x1, `${name} x`).toBeLessThanOrEqual(halfW);
    expect(y0, `${name} y`).toBeGreaterThanOrEqual(-GROUND_SINK);
    expect(y1, `${name} y`).toBeLessThanOrEqual(ENVELOPE.height);
    expect(z0, `${name} z`).toBeGreaterThanOrEqual(-halfD);
    expect(z1, `${name} z`).toBeLessThanOrEqual(halfD);
}

describe('the whiteboard easel layout', () => {
    it('keeps every sticky note within the board face', () => {
        const face = { x: BOARD.faceWidth / 2, y0: BOARD.y - BOARD.faceHeight / 2, y1: BOARD.y + BOARD.faceHeight / 2 };
        const all = Object.values(NOTES).flat();
        expect(all.length).toBeGreaterThanOrEqual(8);
        for (const [x, y, z] of all) {
            expect(Math.abs(x) + NOTE_SIZE / 2).toBeLessThanOrEqual(face.x);
            expect(y - NOTE_SIZE / 2).toBeGreaterThanOrEqual(face.y0);
            expect(y + NOTE_SIZE / 2).toBeLessThanOrEqual(face.y1);
            expect(z).toBeGreaterThan(BOARD.faceZ);
        }
    });

    it('uses the four note colours, and no two notes overlap', () => {
        expect(Object.keys(NOTES).sort()).toEqual(['blue', 'teal', 'violet', 'yellow']);
        const all = Object.values(NOTES).flat();
        for (let i = 0; i < all.length; i++) {
            for (let j = i + 1; j < all.length; j++) {
                const apart = Math.max(Math.abs(all[i][0] - all[j][0]), Math.abs(all[i][1] - all[j][1]));
                expect(apart, `notes ${i} and ${j}`).toBeGreaterThanOrEqual(NOTE_SIZE);
            }
        }
    });

    it('fits the board, legs, tray and markers within the 6×6×5 envelope', () => {
        expectInside('board', [-BOARD.width / 2, BOARD.width / 2], [BOARD.y - BOARD.height / 2, BOARD.y + BOARD.height / 2],
            [-BOARD.depth / 2, BOARD.faceZ + 0.02]);
        for (const [x, y, z] of FRONT_LEGS) {
            expectInside('front leg', [x - LEG.width / 2, x + LEG.width / 2], [y - LEG.length / 2, y + LEG.length / 2], [z - LEG.width / 2, z + LEG.width / 2]);
        }
        const [bx, by, bz] = BACK_LEG.at;
        const c = Math.cos(BACK_LEG.tilt), s = Math.sin(BACK_LEG.tilt);
        const ry = (LEG.length / 2) * c + (LEG.width / 2) * s, rz = (LEG.length / 2) * s + (LEG.width / 2) * c;
        expectInside('back leg', [bx - LEG.width / 2, bx + LEG.width / 2], [by - ry, by + ry], [bz - rz, bz + rz]);
        // The back leg's top leans in behind the board.
        expect(bz + (LEG.length / 2) * s).toBeLessThan(-BOARD.depth / 2);
        const [tx, ty, tz] = TRAY.at;
        expectInside('tray', [tx - TRAY.width / 2, tx + TRAY.width / 2], [ty - TRAY.height / 2, ty + TRAY.height / 2], [tz - TRAY.depth / 2, tz + TRAY.depth / 2]);
        expect(ty + TRAY.height / 2).toBeLessThanOrEqual(BOARD.y - BOARD.height / 2 + 0.05);
        for (const x of MARKER.xs) {
            expectInside('marker', [x - MARKER.length / 2, x + MARKER.length / 2], [MARKER.y - MARKER.radius, MARKER.y + MARKER.radius],
                [MARKER.z - MARKER.radius, MARKER.z + MARKER.radius]);
        }
    });

    it('regression: the component is a function export named WhiteboardEasel', () => {
        expect(typeof easel.WhiteboardEasel).toBe('function');
        expect(easel.WhiteboardEasel.name).toBe('WhiteboardEasel');
    });
});
