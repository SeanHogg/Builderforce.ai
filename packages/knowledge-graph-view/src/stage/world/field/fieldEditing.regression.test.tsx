// @vitest-environment jsdom
/** Editing on the field: what the grips offer and write, and that the stage's pick and the host's selection are one. */
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { Scene } from 'three';
import { describe, expect, it, vi } from 'vitest';
import type { Projector } from '@builderforce/stage3d/kit';
import { U } from '../../../compute/tasks/placement/levelGeometry';
import { AGENT_WORLD_COPY_EN as copy } from '../../../viewSpec/agentWorldCopy';
import type { WorldEditing, WorldObjectPlacement } from '../../../viewSpec/worldEditing';
import type { StageBus } from '../../anchor/stageBus';
import { claimPicks, pickClaimed, publishStagePick } from '../../interaction/stagePick';
import { target } from '../../interaction/targetFixture';
import { setWorldSelected, worldSelectedOf } from '../../interaction/worldSelection';
import { EdgeLabels } from './EdgeLabels';
import { fieldDrags } from './fieldDrags';
import { FieldGrips, gripsOf } from './FieldGrips';
import { WaitingBadges } from './FieldWaiting';
import { fieldObjects } from './fieldObjects';
import { fieldPreviewOf } from './fieldPreview';
import { useFieldSelection } from './useFieldSelection';

/** 10 px per design unit. */
const projector = { width: 800, height: 600, key: 'k', pxPerWorld: 10 / U, project(x: number, _y: number, z: number, out: Float64Array) { out[0] = (x / U) * 10; out[1] = (z / U) * 10; return true; } } as Projector;
const fakeBus = () => ({ projector, invalidate: vi.fn(), onFrame: () => () => true }) as unknown as StageBus;
const row = (id: string, x: number, over: Partial<WorldObjectPlacement> = {}) => ({ id, title: `The ${id}`, object: { x, z: 20, width: 10, depth: 6, ...over } });

const port = (over: Partial<WorldEditing> = {}): WorldEditing => ({
    editable: true, selected: [], select: vi.fn(), edges: [], move: vi.fn(), carried: () => [], resize: vi.fn(), canConnect: () => true, connect: vi.fn(),
    actions: () => ({}), gesture: 'pan', placing: null, pen: null, onCamera: vi.fn(), ...over,
});

function grips(editing: WorldEditing, rows: ReturnType<typeof row>[], objectAt: () => ReturnType<typeof target> | null = () => null) {
    const bus = fakeBus(), preview = fieldPreviewOf(bus), arm = vi.fn();
    let objects = fieldObjects(rows);
    publishStagePick(bus, { objectAt, groundAt: (x, y) => [(x / 10) * U, (y / 10) * U] });
    const ports = fieldDrags(bus, new Scene(), preview, () => ({ editing, objects }), arm);
    render(<FieldGrips bus={bus} copy={copy} objects={objects} selected={editing.selected} designing={false} hidden={false} armed={null} preview={preview} ports={ports} />);
    /** The ground under the board moved: its objects stand somewhere else now, the grips on show are still the old ones. */
    const restand = (next: ReturnType<typeof row>[]) => { objects = fieldObjects(next); };
    return { arm, preview, restand };
}
const pointer = (el: Element, type: string, x: number, y: number) => fireEvent(el, new MouseEvent(type, { clientX: x, clientY: y, bubbles: true, cancelable: true }));
const drag = (el: Element, to: [number, number]) => { pointer(el, 'pointerdown', 100, 100); pointer(el, 'pointermove', ...to); pointer(el, 'pointerup', ...to); };

describe('the grips', () => {
    it('a locked object offers none, a deciding step one connect handle per way out, several selected only their move grips', () => {
        const objects = fieldObjects([row('a', 10, { locked: true }), row('b', 30, { resizable: { width: 2, depth: 1 }, outlets: [{ id: 'yes', name: 'Yes' }, { id: 'no', name: 'No' }] }), row('c', 50)]);
        expect(gripsOf(objects, ['a'], false, copy)).toEqual([]);
        expect(gripsOf(objects, ['b'], false, copy).map((g) => [g.kind, g.label])).toEqual([
            ['move', 'Drag to move: The b'], ['resize', 'Drag to resize: The b'], ['connect', 'Connect from The b: Yes'], ['connect', 'Connect from The b: No']]);
        expect(gripsOf(objects, ['b', 'c'], false, copy).map((g) => g.kind)).toEqual(['move', 'move']);
        expect(gripsOf(objects, [], true, copy).map((g) => g.key)).toEqual(['move:b', 'move:c']);
    });

    it('regression: a drag moves the whole selection in ONE write, and Escape writes nothing', () => {
        const editing = port({ selected: ['a', 'b'] });
        grips(editing, [row('a', 10), row('b', 30)]);
        const grip = screen.getByRole('button', { name: 'Drag to move: The a' });
        drag(grip, [150, 120]);
        expect(editing.move).toHaveBeenCalledTimes(1);
        const moves = vi.mocked(editing.move).mock.calls[0]![0];
        expect(moves.map(({ id }) => id)).toEqual(['a', 'b']);
        expect(moves[0]!.x).toBeCloseTo(15); expect(moves[0]!.z).toBeCloseTo(22);
        pointer(grip, 'pointerdown', 100, 100); pointer(grip, 'pointermove', 200, 100);
        fireEvent.keyDown(window, { key: 'Escape' });
        pointer(grip, 'pointerup', 200, 100);
        expect(editing.move).toHaveBeenCalledTimes(1);
    });

    it('regression: an object somebody else deletes during the drag is left out of the move, and with none left nothing is written', () => {
        const editing = port({ selected: ['a', 'b'] });
        const { restand } = grips(editing, [row('a', 10), row('b', 30)]);
        const grip = screen.getByRole('button', { name: 'Drag to move: The a' });
        pointer(grip, 'pointerdown', 100, 100); pointer(grip, 'pointermove', 150, 120);
        restand([row('b', 30)]);
        pointer(grip, 'pointerup', 150, 120);
        expect(editing.move).toHaveBeenCalledTimes(1);
        expect(editing.move).toHaveBeenCalledWith([{ id: 'b', x: expect.closeTo(35), z: expect.closeTo(22) }]);
        restand([row('a', 10), row('b', 30)]);
        pointer(grip, 'pointerdown', 100, 100); pointer(grip, 'pointermove', 150, 120);
        restand([]);
        pointer(grip, 'pointerup', 150, 120);
        expect(editing.move).toHaveBeenCalledTimes(1);
    });

    it('moves and resizes from the keyboard, never under the smallest size', () => {
        const editing = port({ selected: ['a'] });
        grips(editing, [row('a', 10, { width: 2, depth: 1, resizable: { width: 2, depth: 1 } })]);
        fireEvent.keyDown(screen.getByRole('button', { name: 'Drag to move: The a' }), { key: 'ArrowRight' });
        expect(vi.mocked(editing.move).mock.calls[0]![0][0]!.x).toBeCloseTo(10.3);
        fireEvent.keyDown(screen.getByRole('button', { name: 'Drag to resize: The a' }), { key: 'ArrowLeft' });
        expect(editing.resize).toHaveBeenCalledWith('a', { width: 2, depth: 1 });
    });

    it('regression: a frame is resized from every edge and corner, and the side across from the grip stays still', () => {
        const editing = port({ selected: ['a'] });
        grips(editing, [row('a', 10, { resizable: { width: 2, depth: 1, allSides: true } })]);
        expect(document.querySelectorAll('[data-field-grip="resize"]')).toHaveLength(8);
        drag(screen.getByRole('button', { name: 'Drag to resize: The a (top left corner)' }), [80, 90]);
        expect(editing.resize).toHaveBeenLastCalledWith('a', { width: expect.closeTo(12), depth: expect.closeTo(7), x: expect.closeTo(9), z: expect.closeTo(19.5) });
        const left = screen.getByRole('button', { name: 'Drag to resize: The a (left edge)' });
        fireEvent.keyDown(left, { key: 'ArrowLeft' });
        expect(editing.resize).toHaveBeenLastCalledWith('a', { width: expect.closeTo(10.3), depth: 6, x: expect.closeTo(9.85), z: 20 });
        fireEvent.keyDown(left, { key: 'ArrowUp' });
        expect(editing.resize).toHaveBeenCalledTimes(2);
    });

    it('regression: a board that is stood elsewhere during a resize is resized where it stands now, by how far the side was taken', () => {
        const editing = port({ selected: ['a'] }), resizable = { width: 2, depth: 1, allSides: true };
        const { restand } = grips(editing, [row('a', 10, { resizable })]);
        const corner = screen.getByRole('button', { name: 'Drag to resize: The a (top left corner)' });
        pointer(corner, 'pointerdown', 100, 100); pointer(corner, 'pointermove', 80, 90);
        restand([row('a', 40, { resizable })]);
        pointer(corner, 'pointerup', 80, 90);
        expect(editing.resize).toHaveBeenLastCalledWith('a', { width: expect.closeTo(12), depth: expect.closeTo(7), x: expect.closeTo(39), z: expect.closeTo(19.5) });
        fireEvent.keyDown(screen.getByRole('button', { name: 'Drag to resize: The a (left edge)' }), { key: 'ArrowLeft' });
        expect(editing.resize).toHaveBeenLastCalledWith('a', { width: expect.closeTo(10.3), depth: 6, x: expect.closeTo(39.85), z: 20 });
    });

    it('regression: the grip of a put-away frame opens it and resizes nothing; a locked one has no grip', () => {
        const editing = port({ selected: ['a'], expand: vi.fn() });
        grips(editing, [row('a', 10, { collapsed: true })]);
        const grip = screen.getByRole('button', { name: 'Open to resize: The a' });
        drag(grip, [200, 200]);
        expect(editing.resize).not.toHaveBeenCalled();
        fireEvent.click(grip);
        fireEvent.keyDown(grip, { key: 'ArrowRight' });
        expect(vi.mocked(editing.expand!).mock.calls).toEqual([['a'], ['a']]);
        expect(gripsOf(fieldObjects([row('a', 10, { collapsed: true, locked: true })]), ['a'], false, copy)).toEqual([]);
    });

    it('regression: an object an agent asked to remove says so on the ground, and a press opens its question', () => {
        const open = vi.fn(), bus = fakeBus();
        const waiting = [...fieldObjects([row('a', 10, { waiting: 'Mail agent wants to remove this' })]).values()];
        render(<WaitingBadges bus={bus} waiting={waiting} preview={fieldPreviewOf(bus)} open={open} label={copy.waitingLabel} />);
        fireEvent.click(screen.getByRole('button', { name: 'The a: Mail agent wants to remove this. Press to open it.', hidden: true }));
        expect(open).toHaveBeenCalledWith('a');
    });

    it('regression: a connection carries the step’s own way out, and one the host refuses is not made', () => {
        const editing = port({ selected: ['a'] });
        const { arm } = grips(editing, [row('a', 10, { outlets: [{ id: 'yes', name: 'Yes' }] }), row('b', 30)], () => target('card', { key: 'b' }));
        const handle = screen.getByRole('button', { name: 'Connect from The a: Yes' });
        drag(handle, [300, 200]);
        expect(editing.connect).toHaveBeenCalledWith('a', 'b', 'yes');
        editing.canConnect = () => false;
        drag(handle, [300, 200]);
        expect(editing.connect).toHaveBeenCalledTimes(1);
        // Enter on the handle is a click with no pointer behind it.
        fireEvent.click(handle, { detail: 0 });
        expect(arm).toHaveBeenCalledWith('a', 'yes');
    });

    it('regression: a finger that wanders 6 px on a grip has not dragged it, a mouse that does has', () => {
        const editing = port({ selected: ['a'] });
        const { arm } = grips(editing, [row('a', 10, { outlets: [{ id: 'yes', name: 'Yes' }] }), row('b', 30)], () => target('card', { key: 'b' }));
        const move = screen.getByRole('button', { name: 'Drag to move: The a' }), handle = screen.getByRole('button', { name: 'Connect from The a: Yes' });
        const wander = (el: Element, pointerType: string) => {
            for (const [type, x] of [['pointerdown', 100], ['pointermove', 106], ['pointerup', 106]] as const) {
                fireEvent(el, new PointerEvent(type, { pointerId: 1, pointerType, clientX: x, clientY: 100, bubbles: true, cancelable: true }));
            }
        };
        wander(move, 'touch'); wander(handle, 'touch');
        expect(editing.move).not.toHaveBeenCalled();
        expect(editing.connect).not.toHaveBeenCalled();
        expect(arm).toHaveBeenCalledWith('a', 'yes');
        wander(move, 'mouse'); wander(handle, 'mouse');
        expect(editing.move).toHaveBeenCalledTimes(1);
        expect(editing.connect).toHaveBeenCalledWith('a', 'b', 'yes');
        expect(arm).toHaveBeenCalledTimes(1);
    });
});

describe('one selection', () => {
    it('regression: a pick on the field selects it for the host, several have no pick, and another object’s pick lets go', () => {
        const bus = fakeBus(), objects = fieldObjects([row('a', 10), row('b', 30)]);
        let editing = port();
        const { rerender } = renderHook(() => useFieldSelection(bus, editing, objects));
        act(() => setWorldSelected(bus, 'a'));
        expect(editing.select).toHaveBeenCalledWith(['a'], 'only');
        editing = port({ selected: ['a'] }); rerender();
        expect(editing.select).not.toHaveBeenCalled();
        editing = port({ selected: ['a', 'b'] }); rerender();
        expect(worldSelectedOf(bus)).toBeNull();
        expect(editing.select).not.toHaveBeenCalled();
        editing = port({ selected: ['b'] }); rerender();
        expect(worldSelectedOf(bus)).toBe('b');
        act(() => setWorldSelected(bus, 'building:x'));
        expect(editing.select).toHaveBeenCalledWith([], 'only');
        editing = port({ selected: [] }); rerender();
        expect(worldSelectedOf(bus)).toBe('building:x');
    });

    it('regression: a field that goes takes its pick off the stage, which stays, and lets nothing of the host’s go', () => {
        const bus = fakeBus(), objects = fieldObjects([row('a', 10)]), editing = port({ selected: ['a'] });
        const first = renderHook(() => useFieldSelection(bus, editing, objects));
        expect(worldSelectedOf(bus)).toBe('a');
        first.unmount();
        expect(worldSelectedOf(bus)).toBeNull();
        expect(editing.select).not.toHaveBeenCalled();
        // A pick of something else on the stage is not the field's.
        const second = renderHook(() => useFieldSelection(bus, port(), objects));
        act(() => setWorldSelected(bus, 'building:x'));
        second.unmount();
        expect(worldSelectedOf(bus)).toBe('building:x');
    });

    it('a connection waiting for its other end takes one pick, then the picks are the stage’s again', () => {
        const bus = fakeBus(), claim = vi.fn(() => true), off = claimPicks(bus, claim);
        expect(pickClaimed(bus, target('card'))).toBe(true);
        off();
        expect(pickClaimed(bus, target('card'))).toBe(false);
        expect(claim).toHaveBeenCalledTimes(1);
    });
});

describe('the connections’ words', () => {
    it('show over a path long enough to carry them, and only for a connection with a word', () => {
        const bus = fakeBus(), objects = fieldObjects([row('a', 10), row('b', 60), row('c', 21.5)]);
        const edges = [{ id: '1', from: 'a', to: 'b', label: 'feeds' }, { id: '2', from: 'a', to: 'c', label: 'near' }, { id: '3', from: 'b', to: 'c', label: '' }];
        const { container } = render(<EdgeLabels bus={bus} edges={edges} objects={objects} preview={fieldPreviewOf(bus)} />);
        const shown = [...container.querySelectorAll<HTMLElement>('[data-edge]')];
        expect(shown.map((el) => [el.textContent, el.hidden])).toEqual([['feeds', false], ['near', true]]);
    });
});
