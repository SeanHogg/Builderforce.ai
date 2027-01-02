/** regression: a sign that drops below another never lands on a third one: two sessions of one name keep two signs that can be read. */
import { expect, it } from 'vitest';
import { keepOnStage, pinOnStage, type PlacedSign } from './keepOnStage';

const SIZE = { width: 100, height: 30 };
const standing = (): PlacedSign[] => [{ x: 400, y: 340, h: 30, half: 58 }, { x: 400, y: 300, h: 30, half: 58 }];
const apart = (signs: readonly PlacedSign[]) => signs.every((a, i) => signs.every((b, j) => i === j
    || Math.abs(a.x - b.x) >= a.half + b.half || a.y <= b.y - b.h || b.y <= a.y - a.h));

it.each([
    ['one pinned on its place', (placed: PlacedSign[]) => pinOnStage({ x: 400, y: 300, ok: true }, SIZE, { width: 800, height: 600 }, placed)],
    ['one kept on the stage', (placed: PlacedSign[]) => keepOnStage({ x: 400, y: 300, ok: true }, SIZE, 800, placed)],
])('regression: %s drops below all that are in its way', (_which, place) => {
    const placed = standing();
    expect(place(placed)).toEqual({ x: 400, y: 378 });
    expect(placed).toHaveLength(3);
    expect(apart(placed)).toBe(true);
});
