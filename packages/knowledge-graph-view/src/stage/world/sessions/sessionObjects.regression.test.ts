/** regression: every session's objects stand on its own ground, the entered one's excepted: its board draws those itself. */
import { expect, it } from 'vitest';
import type { StandingSession } from '../../../viewSpec/sessions/worldSessions';
import { MOST_DRAWN, objectsOfOthers } from './SessionObjects';

const session = (id: string, x: number, marks?: StandingSession['marks']): StandingSession => ({
    id, title: id, stand: { on: 'ground', auto: true, area: { x, y: 20, w: 14, h: 10, hue: 20 } }, objectCount: 1, needsYou: 0, running: false, canEdit: true, ...(marks && { marks }),
});
const A = session('a', 40, [['note', 0, 0, 200, 150]]), B = session('b', 70, [['note', 0, 0, 200, 150], ['table', 9000, 9000, 200, 150]]);

it('regression: with no session entered, each one\'s objects stand inside its own area', () => {
    const objects = objectsOfOthers([A, B, session('empty', 100)], null);
    expect(objects.map(({ row, at }) => [row.id, at.kind])).toEqual([['a:0', 'note'], ['b:0', 'note']]);
    for (const [i, { stand: { area } }] of [A, B].entries()) {
        const { x, z } = objects[i]!.at;
        expect(x).toBeGreaterThan(area.x);
        expect(x).toBeLessThan(area.x + area.w);
        expect(z).toBeGreaterThan(area.y);
        expect(z).toBeLessThan(area.y + area.h);
    }
});

it('regression: a World of very many objects draws only so many, some in every session, and the same ones when one is entered', () => {
    const marks = Array.from({ length: 40 }, () => ['note', 0, 0, 200, 150] as const), crowd = Array.from({ length: 50 }, (_, i) => session(`s${i}`, 40 + i, marks));
    const objects = objectsOfOthers(crowd, null);
    expect(objects).toHaveLength(MOST_DRAWN);
    expect(new Set(objects.map(({ row }) => row.id.split(':')[0])).size).toBe(50);
    expect(objectsOfOthers(crowd, 's0')).toEqual(objects.filter(({ row }) => !row.id.startsWith('s0:')));
});

it('regression: entering one leaves the others\' objects as they stood', () => {
    const before = objectsOfOthers([A, B], null);
    expect(objectsOfOthers([A, B], 'a')).toEqual(before.filter(({ row }) => row.id === 'b:0'));
});
