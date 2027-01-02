// @vitest-environment jsdom
/** The field while a tool is in hand: no grips, and another object's badge puts the waiting object down instead of being picked. */
import { act, render, screen, waitFor } from '@testing-library/react';
import { Scene } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Projector } from '@builderforce/stage3d/kit';
import { U } from '../../../compute/tasks/placement/levelGeometry';
import { AGENT_WORLD_COPY_EN as copy } from '../../../viewSpec/agentWorldCopy';
import type { WorldEditing } from '../../../viewSpec/worldEditing';
import type { StageBus } from '../../anchor/stageBus';
import { groundHeld } from '../../interaction/groundHold';
import { pickClaimed, publishStagePick } from '../../interaction/stagePick';
import { target } from '../../interaction/targetFixture';
import OVERLAYS_CSS from '../worldOverlays.css?raw';
import FIELD_CSS from './field.css?raw';

const stage = vi.hoisted(() => ({ three: {} as { scene: unknown; gl: { domElement: HTMLCanvasElement } } }));
vi.mock('@react-three/fiber', async (original) => ({ ...(await original<Record<string, unknown>>()), useThree: () => stage.three }));

const { FieldEditing } = await import('./FieldEditing');
const { FieldGrips } = await import('./FieldGrips');
const { WaitingBadges } = await import('./FieldWaiting');
const { fieldObjects } = await import('./fieldObjects');
const { fieldPreviewOf } = await import('./fieldPreview');

const projector = { width: 800, height: 600, key: 'k', pxPerWorld: 10 / U, project(x: number, _y: number, z: number, out: Float64Array) { out[0] = (x / U) * 10; out[1] = (z / U) * 10; return true; } } as Projector;
const objects = fieldObjects([{ id: 'a', title: 'The a', object: { x: 10, z: 20, width: 10, depth: 6, waiting: 'Keep it?' } }]);
const port = (over: Partial<WorldEditing> = {}): WorldEditing => ({
    editable: true, selected: ['a'], select: vi.fn(), edges: [], move: vi.fn(), carried: () => [], resize: vi.fn(), canConnect: () => true, connect: vi.fn(),
    actions: () => ({}), gesture: 'pan', placing: null, pen: null, onCamera: vi.fn(), ...over,
});
const fakeBus = () => ({ projector, invalidate: vi.fn(), onFrame: () => () => true }) as unknown as StageBus;

function field() {
    const host = document.createElement('div'), canvas = document.createElement('canvas');
    host.append(canvas);
    document.body.append(host);
    stage.three = { scene: new Scene(), gl: { domElement: canvas } };
    const bus = fakeBus(), preview = fieldPreviewOf(bus);
    const tree = (editing: WorldEditing) => <FieldEditing bus={bus} editing={editing} objects={objects} preview={preview} />;
    const { rerender } = render(tree(port()));
    return { bus, show: (over: Partial<WorldEditing>) => rerender(tree(port(over))) };
}
const grips = () => document.querySelectorAll('[data-field-grip]');
const pen = { stroke: vi.fn() } as unknown as NonNullable<WorldEditing['pen']>;

afterEach(() => { document.body.replaceChildren(); });

describe('the field with a tool in hand', () => {
    it('regression: the grips go while the pen draws, so a stroke cannot begin on one, and are back after it', async () => {
        const { show } = field();
        await waitFor(() => expect(grips().length).toBeGreaterThan(0));
        show({ pen });
        await waitFor(() => expect(grips()).toHaveLength(0));
        show({});
        await waitFor(() => expect(grips().length).toBeGreaterThan(0));
    });

    it('regression: a stroke is drawn with the pen it began with, though the board is stood elsewhere or the pen put away before it ends', () => {
        const { bus, show } = field(), canvas = document.querySelector('canvas')!;
        publishStagePick(bus, { objectAt: () => null, groundAt: (x, y) => [(x / 10) * U, (y / 10) * U] });
        const first = { stroke: vi.fn() } as unknown as typeof pen, later = { stroke: vi.fn() } as unknown as typeof pen;
        const send = (type: string, x: number) => act(() => { canvas.dispatchEvent(new MouseEvent(type, { clientX: x, clientY: 20, bubbles: true, cancelable: true })); });
        show({ pen: first });
        for (const over of [{ pen: later }, {}]) {
            send('pointerdown', 10); send('pointermove', 40);
            show(over);
            send('pointerup', 40);
            show({ pen: first });
        }
        expect(first.stroke).toHaveBeenCalledTimes(2);
        expect(later.stroke).not.toHaveBeenCalled();
    });

    it('regression: while an object waits for its spot, picking another one puts it down there and picks nothing', async () => {
        const { bus, show } = field(), at = vi.fn();
        const card = target('card', { key: 'a', min: [0, 0, 0], max: [2 * U, U, 4 * U] });
        expect(pickClaimed(bus, card)).toBe(false);
        show({ placing: { name: 'Note', width: 4, depth: 3, at, cancel: vi.fn() } });
        await waitFor(() => expect(grips()).toHaveLength(0));
        act(() => { expect(pickClaimed(bus, card)).toBe(true); });
        expect(at).toHaveBeenCalledTimes(1);
        expect(at.mock.calls[0]![0]).toBeCloseTo(1);
        expect(at.mock.calls[0]![1]).toBeCloseTo(2);
        show({ pen });
        expect(pickClaimed(bus, card)).toBe(false);
    });

    it('regression: with Connect in hand the field asks for the first object, then for the second, and every pick is the tool\'s', async () => {
        const { bus, show } = field(), pick = vi.fn(), cancel = vi.fn();
        const card = target('card', { key: 'a' });
        const hint = () => document.querySelector('[data-testid="aw-field-notice"]')?.textContent;
        show({ connecting: { from: null, pick, cancel } });
        await waitFor(() => expect(hint()).toBe(copy.connectFirst));
        // No grip to press by mistake, and a press on the ground between the objects starts nothing.
        expect(grips()).toHaveLength(0);
        expect(groundHeld(bus)).toBe(true);
        expect(pickClaimed(bus, card)).toBe(true);
        expect(pick).toHaveBeenCalledExactlyOnceWith('a');
        show({ connecting: { from: 'a', pick, cancel } });
        await waitFor(() => expect(hint()).toBe(copy.connectPick.replace('{name}', 'The a')));
        act(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true })); });
        expect(cancel).toHaveBeenCalledTimes(1);
        show({});
        await waitFor(() => expect(hint()).toBeUndefined());
        expect(pickClaimed(bus, card)).toBe(false);
        expect(groundHeld(bus)).toBe(false);
    });

    it('regression: from the first object a line follows the pointer, says whether the object under it can be joined, and goes with the tool', () => {
        const { bus, show } = field(), box = document.querySelector('canvas')!.parentElement!;
        let over: ReturnType<typeof target> | null = null;
        publishStagePick(bus, { objectAt: () => over, groundAt: (x, y) => [x * U, y * U] });
        const line = () => fieldPreviewOf(bus).state.line;
        const point = (x: number, y: number, buttons = 0) => act(() => { box.dispatchEvent(new MouseEvent('pointermove', { clientX: x, clientY: y, buttons })); });
        const connecting = { from: null, pick: vi.fn(), cancel: vi.fn() };
        show({ connecting });
        point(3, 4);
        expect(line()).toBeNull();
        const canConnect = vi.fn(() => true);
        show({ connecting: { ...connecting, from: 'a' }, canConnect });
        point(3, 4);
        expect(line()).toMatchObject({ to: { x: 3, z: 4 }, allowed: false });
        over = target('card', { key: 'a' });
        point(5, 6);
        expect(canConnect).toHaveBeenCalledWith('a', 'a');
        expect(line()).toMatchObject({ to: { x: 5, z: 6 }, allowed: true });
        // A held button turns the camera: the line waits.
        point(9, 9, 1);
        expect(line()).toMatchObject({ to: { x: 5, z: 6 } });
        show({});
        expect(line()).toBeNull();
    });

    it('regression: the whole stage says the ground has the pointer, so the host\'s sign and the plates of places and agents let it through', () => {
        const { show } = field(), box = document.querySelector('canvas')!.parentElement!;
        expect(box.dataset.groundUse).toBeUndefined();
        show({ pen });
        expect(box.dataset.groundUse).toBe('draw');
        show({ placing: { name: 'Note', width: 4, depth: 3, at: vi.fn(), cancel: vi.fn() } });
        expect(box.dataset.groundUse).toBe('place');
        show({});
        expect(box.dataset.groundUse).toBeUndefined();
        expect(FIELD_CSS).toContain('[data-ground-use] .aw-field-sign, [data-ground-use] .aw-field-sign * { pointer-events: none; }');
        const plates = /\[data-ground-use\] :is\(([^)]*)\) \{ pointer-events:none; \}/.exec(OVERLAYS_CSS);
        expect(plates?.[1]?.split(', ')).toEqual(['.aw-plate', '.aw-place-plate', '.aw-lot-sign', '.aw-sign-anchor']);
    });

    it('regression: the keyboard goes from a grip that steps aside to its object\'s badge, which stands in another overlay', async () => {
        const bus = fakeBus(), preview = fieldPreviewOf(bus);
        const tree = (hidden: boolean) => <div>
            <div className="aw-interaction"><button type="button" data-handle="a">badge</button></div>
            <div className="aw-interaction"><FieldGrips bus={bus} copy={copy} objects={objects} selected={['a']} designing={false} hidden={hidden} armed={null} preview={preview} ports={{} as never} /></div>
        </div>;
        const { rerender } = render(tree(false));
        document.querySelector<HTMLElement>('[data-field-grip="move"]')!.focus();
        rerender(tree(true));
        await waitFor(() => expect(document.activeElement).toBe(screen.getByText('badge')));
    });

    it('regression: an open question on the ground says that the ground has the pointer', () => {
        const bus = fakeBus(), waiting = [...objects.values()], base = { bus, waiting, preview: fieldPreviewOf(bus), open: vi.fn(), label: copy.waitingLabel };
        const { rerender } = render(<WaitingBadges {...base} />);
        expect(screen.getByTestId('aw-field-waiting').dataset.groundUse).toBeUndefined();
        rerender(<WaitingBadges {...base} use="draw" />);
        expect(screen.getByTestId('aw-field-waiting').dataset.groundUse).toBe('draw');
    });
});
