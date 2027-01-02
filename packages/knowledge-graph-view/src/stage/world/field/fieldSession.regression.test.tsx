// @vitest-environment jsdom
/** regression: a gesture that was under way when another session was entered went on, and wrote to the board of that one. */
import { useEffect } from 'react';
import { cleanup, render } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { WorldEditing } from '../../../viewSpec/worldEditing';
import { StageBusContext, type StageBus } from '../../anchor/stageBus';
import { WorkspaceSiteContext, type WorkspaceSiteValue } from '../hq/siteContext';
import { bindFieldGestures, type FieldGesturePorts } from './fieldGestures';

const { box, canvas } = vi.hoisted(() => ({ box: document.createElement('div'), canvas: document.createElement('canvas') }));

/** What is drawn on the ground is not asked about here. */
vi.mock('./FieldLines', () => ({ FieldEdges: () => null, FieldOutlines: () => null }));
vi.mock('./FieldVeils', () => ({ FieldVeils: () => null }));
vi.mock('./FieldPeople', () => ({ PeopleSelections: () => null }));
/** The real gestures, each drawing on the board that is being edited now, as `FieldEditing` binds them. */
vi.mock('./FieldEditing', () => ({
    FieldEditing: ({ editing }: { editing: WorldEditing }) => {
        useEffect(() => {
            const nothing = () => undefined;
            const ports: FieldGesturePorts = {
                gesture: () => 'draw', cameraPointers: () => null, groundAt: (x, z) => ({ x, z }), onMarkStart: nothing, onMark: nothing, onBox: nothing,
                onBoxEnd: nothing, onTap: nothing, onPlaceMove: nothing, onPlace: nothing, onCancel: nothing,
                onMarkEnd: (points) => live.pen!.stroke(points),
            };
            return bindFieldGestures(box, canvas, () => ports);
        }, []);
        live = editing;
        return null;
    },
}));

import { ObjectField } from './ObjectField';

let live: WorldEditing;
const board = () => { const stroke = vi.fn(); return { stroke, editing: { editable: true, selected: [], edges: [], pen: { stroke }, placing: null } as unknown as WorldEditing }; };
const field = (entered: string, editing: WorldEditing) => (
    <StageBusContext.Provider value={{} as StageBus}>
        <WorkspaceSiteContext.Provider value={{ places: [], editing, sessions: { list: [], entered } } as unknown as WorkspaceSiteValue}>
            <ObjectField {...({ colors: {}, world: null } as unknown as Parameters<typeof ObjectField>[0])} />
        </WorkspaceSiteContext.Provider>
    </StageBusContext.Provider>
);
const send = (type: string, x: number, y: number) => {
    const e = new MouseEvent(type, { clientX: x, clientY: y, bubbles: true, cancelable: true });
    Object.defineProperty(e, 'pointerId', { value: 1 });
    canvas.dispatchEvent(e);
};

box.append(canvas);
document.body.append(box);
afterEach(cleanup);

it('regression: a stroke begun in one session ends with it, and is drawn in neither', () => {
    const a = board(), b = board();
    const { rerender } = render(field('a', a.editing));
    send('pointerdown', 1, 1); send('pointermove', 5, 5);
    rerender(field('b', b.editing));
    send('pointermove', 9, 9); send('pointerup', 9, 9);
    expect(a.stroke).not.toHaveBeenCalled();
    expect(b.stroke).not.toHaveBeenCalled();
    send('pointerdown', 1, 1); send('pointerup', 2, 2);
    expect(b.stroke).toHaveBeenCalledTimes(1);
});

it('a stroke goes on while its own session is drawn again', () => {
    const a = board();
    const { rerender } = render(field('a', a.editing));
    send('pointerdown', 1, 1);
    rerender(field('a', { ...a.editing }));
    send('pointerup', 5, 5);
    expect(a.stroke).toHaveBeenCalledTimes(1);
});
