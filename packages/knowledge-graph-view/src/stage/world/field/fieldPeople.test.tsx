// @vitest-environment jsdom
/** The others' pointers on the field: each one over the spot it points at, and nothing for somebody who points nowhere. */
import { act, render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { Projector } from '@builderforce/stage3d/kit';
import { U } from '../../../compute/tasks/placement/levelGeometry';
import type { WorldPerson } from '../../../viewSpec/worldEditing';
import type { StageBus } from '../../anchor/stageBus';
import { PeopleCursors } from './FieldPeople';

/** `px` screen px per design unit. */
const projector = (px: number) => ({
    width: 800, height: 600, key: `${px}`, pxPerWorld: px / U,
    project(x: number, _y: number, z: number, out: Float64Array) { out[0] = (x / U) * px; out[1] = (z / U) * px; return true; },
}) as Projector;

function stage(first: Projector) {
    const fns = new Set<(projector: Projector) => void>();
    const bus = { projector: first, onFrame: (fn: (projector: Projector) => void) => { fns.add(fn); return () => fns.delete(fn); } };
    const frame = (next: Projector) => { bus.projector = next; for (const fn of fns) fn(next); };
    return { bus: bus as unknown as StageBus, frame };
}
function peopleStore(people: readonly WorldPerson[]) {
    const fns = new Set<() => void>();
    return {
        read: () => people,
        subscribe: (fn: () => void) => { fns.add(fn); return () => { fns.delete(fn); }; },
        publish: (next: readonly WorldPerson[]) => { people = next; for (const fn of fns) fn(); },
    };
}
const person = (id: string, at: WorldPerson['at'], over: Partial<WorldPerson> = {}): WorldPerson => ({ id, name: id, colour: 'rgb(1, 2, 3)', at, selected: [], ...over });
const cursor = (root: HTMLElement, id: string) => root.querySelector<HTMLElement>(`[data-person="${id}"]`);

describe('PeopleCursors', () => {
    it('draws each pointer over its spot, in the person’s colour and with their name, and none for a selection alone', () => {
        const { container } = render(<PeopleCursors bus={stage(projector(10)).bus} people={peopleStore([person('maya', { x: 12, z: 7 }, { name: 'Maya' }), person('reeve', null, { selected: ['card'] })])} />);
        const maya = cursor(container, 'maya')!;
        expect(maya.style.transform).toBe('translate(120px, 70px)');
        expect(maya.style.color).toBe('rgb(1, 2, 3)');
        expect(maya.textContent).toBe('Maya');
        expect(maya.hidden).toBe(false);
        expect(cursor(container, 'reeve')).toBeNull();
    });

    it('regression: a pointer stays on its spot while the camera moves, and is hidden when that spot leaves the stage', () => {
        const { bus, frame } = stage(projector(10));
        const { container } = render(<PeopleCursors bus={bus} people={peopleStore([person('maya', { x: 30, z: 7 })])} />);
        frame(projector(20));
        expect(cursor(container, 'maya')!.style.transform).toBe('translate(600px, 140px)');
        frame(projector(40));
        expect(cursor(container, 'maya')!.hidden).toBe(true);
    });

    it('follows a pointer that moves, and drops one that leaves', () => {
        const people = peopleStore([person('maya', { x: 1, z: 1 })]);
        const { container } = render(<PeopleCursors bus={stage(projector(10)).bus} people={people} />);
        act(() => people.publish([person('maya', { x: 5, z: 6 })]));
        expect(cursor(container, 'maya')!.style.transform).toBe('translate(50px, 60px)');
        act(() => people.publish([]));
        expect(cursor(container, 'maya')).toBeNull();
    });
});
