import { describe, expect, it } from 'vitest';
import { solidKit } from './solidKit';

const { box, cyl, ball, ring, plate, gable, each } = solidKit<'w' | 'lit', 'wall' | 'lamp'>((name) => (name === 'w' ? 'wall' : 'lamp'));

describe('the kit models are built with', () => {
    it('reads a paint: its material, whether it glows, and its shade', () => {
        expect(box('w', 0, 0, 0, 1, 1, 1)).toEqual({ shape: 'box', x: 0, y: 0, z: 0, w: 1, h: 1, d: 1, tone: 'wall' });
        expect(box('!lit+', 0, 0, 0, 1, 1, 1)).toMatchObject({ tone: 'lamp', unlit: true, shade: 'light' });
        expect(box('w-', 0, 0, 0, 1, 1, 1)).toMatchObject({ tone: 'wall', shade: 'deep' });
    });

    it('rounds and turns only what asks for it', () => {
        expect(box('w', 0, 0, 0, 1, 1, 1, { r: 0.2, rx: 0.3, ry: 0.4 })).toMatchObject({ round: 0.2, tilt: [0.3, 0], turn: 0.4 });
        expect(Object.keys(box('w', 0, 0, 0, 1, 1, 1))).not.toEqual(expect.arrayContaining(['round', 'tilt', 'turn']));
    });

    it('takes radii, and the middle of a ball and a ring', () => {
        expect(cyl('w', 0, 1, 0, 2, 3, 1)).toMatchObject({ y: 1, w: 4, h: 3, d: 4, top: 0.5 });
        expect(ball('w', 0, 5, 0, 2)).toMatchObject({ y: 3, w: 4, h: 4 });
        expect(ring('w', 0, 5, 0, 1, 0.25)).toMatchObject({ y: 3.75, w: 2.5, h: 2.5, d: 0.5 });
    });

    it('a plate keeps its points: they fill its box from its foot', () => {
        expect(gable('w', 1, 2, 3, 4, 1, 2)).toMatchObject({ shape: 'prism', x: 1, y: 2, z: 3, w: 4, h: 1, d: 2, outline: [-0.5, 0, 0.5, 0, 0, 1] });
        expect(plate('w', [[1, 1], [3, 1], [3, 2]], 0, 1, 0, 0)).toMatchObject({ x: 2, y: 1, w: 2, h: 1 });
    });

    it('lays the same part at each place, one or several at a time', () => {
        expect(each([1, 2], (x) => box('w', x, 0, 0, 1, 1, 1)).map(({ x }) => x)).toEqual([1, 2]);
        expect(each([1, 2], (x) => [box('w', x, 0, 0, 1, 1, 1), ball('lit', x, 1, 0, 1)])).toHaveLength(4);
    });
});
