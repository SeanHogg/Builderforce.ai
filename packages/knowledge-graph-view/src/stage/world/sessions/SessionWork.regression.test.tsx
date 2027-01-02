// @vitest-environment jsdom
/** regression: a session is placed, moved, resized and merged on the ground itself, by pointer and by keyboard. */
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { Scene } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PlacedSessionArea } from '@builderforce/creation-canvas-contract';
import type { Projector } from '@builderforce/stage3d/kit';
import { U } from '../../../compute/tasks/placement/levelGeometry';
import { AGENT_WORLD_COPY_EN as copy } from '../../../viewSpec/agentWorldCopy';
import { managedSessions } from '../../../viewSpec/sessions/managedSessions.test-util';
import type { SessionTask } from '../../../viewSpec/sessions/sessionDesk';
import { inTheWayOf, middleOf } from '../../../viewSpec/sessions/sessionMoves';
import type { WorldSessionEntry } from '../../../viewSpec/sessions/worldSessions';
import type { StageBus } from '../../anchor/stageBus';
import { groundHeld } from '../../interaction/groundHold';
import { publishStagePick } from '../../interaction/stagePick';
import { nearestSpot } from './sessionGround';
import { SessionWork } from './SessionWork';

const stage = vi.hoisted(() => ({ three: null as unknown }));
vi.mock('@react-three/fiber', async (original) => ({
    ...(await original<Record<string, unknown>>()),
    useThree: (pick?: (state: unknown) => unknown) => (pick ? pick(stage.three) : stage.three),
}));

/** Pixels to a design unit, on the pointer's way down and the projector's way up. */
const PX = 10;
const projector = { width: 1600, height: 900, key: 'k', pxPerWorld: PX / U, project(x: number, _y: number, z: number, out: Float64Array) { out[0] = (x / U) * PX; out[1] = (z / U) * PX; return true; } } as Projector;

/** Open ground with room to go about in, and Plan standing in the middle of it. */
const ROOM = nearestSpot({ x: 30, y: 40, w: 34, h: 28 }, inTheWayOf(managedSessions(), []), Infinity)!;
const HERE = { x: Math.ceil(ROOM.x) + 9, y: Math.ceil(ROOM.y) + 8, w: 14, h: 10, hue: 20 } satisfies PlacedSessionArea;
const placed = (area: PlacedSessionArea): Partial<WorldSessionEntry> => ({ stand: { on: 'ground', auto: false, area } });

function ground(task: SessionTask, patch: Parameters<typeof managedSessions>[0] = { 1: placed(HERE) }) {
    const host = document.createElement('div'), canvas = document.createElement('canvas');
    host.append(canvas);
    document.body.append(host);
    stage.three = { scene: new Scene(), gl: { domElement: canvas }, invalidate: vi.fn() };
    const bus = { projector, invalidate: vi.fn(), pick: () => null, onFrame: () => () => undefined } as unknown as StageBus;
    publishStagePick(bus, { objectAt: () => null, groundAt: (x, y) => [(x / PX) * U, (y / PX) * U] });
    const sessions = managedSessions(patch), { desk } = sessions.manage;
    desk.start(task);
    const view = render(<SessionWork bus={bus} sessions={sessions} copy={copy} />);
    const send = (type: string, { x, z }: { x: number; z: number }, shiftKey = false) => {
        const e = new MouseEvent(type, { clientX: x * PX, clientY: z * PX, shiftKey, bubbles: true, cancelable: true });
        Object.defineProperty(e, 'pointerId', { value: 1 });
        act(() => { canvas.dispatchEvent(e); });
    };
    return { bus, sessions, desk, view, send, press: (at: { x: number; z: number }, shiftKey = false) => { for (const type of ['pointerdown', 'pointerup', 'click']) send(type, at, shiftKey); } };
}
const bar = () => document.querySelector<HTMLElement>('[data-testid="aw-session-bar"]');
const button = (name: string) => [...document.querySelectorAll('button')].find(({ textContent }) => textContent === name)!;
const PLACE: SessionTask = { kind: 'place', title: 'New', hue: 40 };
const HQ = { x: 0, z: 0 };

afterEach(() => { cleanup(); document.body.replaceChildren(); });

describe('a new session looks for its place', () => {
    it('regression: an outline already stands on a spot that fits, and "Place here" takes it', async () => {
        const { desk, sessions, bus } = ground(PLACE);
        expect(desk.aim?.refusal).toBeNull();
        const { x, y, w, h } = desk.aim!.area;
        expect(groundHeld(bus)).toBe(true);
        await waitFor(() => expect(bar()?.textContent).toContain('New'));
        fireEvent.click(button(copy.sessionPlaceHere));
        await waitFor(() => expect(sessions.manage.create).toHaveBeenCalledWith({ title: 'New', area: { x, y, w, h, hue: 40 } }));
        await waitFor(() => expect(desk.state.task).toEqual({ kind: 'resize', id: 'new', fresh: true }));
    });

    it('regression: it follows the pointer, and where none fits it says why and places nothing', async () => {
        const { desk, sessions, send, press } = ground(PLACE), to = { x: HERE.x + 7, z: HERE.y + 5 };
        send('pointermove', HQ);
        expect(desk.aim?.refusal).toMatchObject({ reason: 'taken', by: { site: 'hq' } });
        await waitFor(() => expect(document.querySelector('[data-testid="aw-session-tag"]')?.textContent).toContain(copy.groundHq));
        press(HQ);
        expect(sessions.manage.create).not.toHaveBeenCalled();
        await waitFor(() => expect(bar()?.querySelector('[role="alert"]')?.textContent).toContain(copy.groundHq));
        // Right in the middle of Plan there is no open ground near enough either.
        send('pointermove', to);
        expect(desk.aim?.refusal).toMatchObject({ reason: 'taken', by: { name: 'Plan' } });
    });

    it('regression: a drag draws its size', async () => {
        const { sessions, send } = ground(PLACE, {}), from = { x: HERE.x, z: HERE.y }, to = { x: HERE.x + 18, z: HERE.y + 12 };
        send('pointerdown', from); send('pointermove', to); send('pointerup', to);
        await waitFor(() => expect(sessions.manage.create).toHaveBeenCalledWith({ title: 'New', area: { x: from.x, y: from.z, w: 18, h: 12, hue: 40 } }));
    });

    it('regression: the arrow keys move the outline, Shift further, and Escape calls it off', () => {
        const { desk, send, bus } = ground(PLACE, {}), middle = middleOf(HERE);
        send('pointermove', middle);
        expect(desk.aim?.area).toEqual({ x: HERE.x, y: HERE.y, w: 14, h: 10 });
        act(() => { fireEvent.keyDown(window, { key: 'ArrowRight' }); });
        expect(desk.aim?.area).toMatchObject({ x: HERE.x + 1, y: HERE.y });
        act(() => { fireEvent.keyDown(window, { key: 'ArrowDown', shiftKey: true }); });
        expect(desk.aim?.area).toMatchObject({ x: HERE.x + 1, y: HERE.y + 4 });
        act(() => { fireEvent.keyDown(window, { key: 'Escape' }); });
        expect(desk.state.task).toBeNull();
        expect(desk.aim).toBeNull();
        expect(groundHeld(bus)).toBe(false);
    });
});

describe('a session that is moved', () => {
    it('regression: a click on open ground puts it there with its size and colour', async () => {
        const { desk, sessions, press } = ground({ kind: 'move', id: '1' });
        press({ x: HERE.x + 9, z: HERE.y + 8 });
        await waitFor(() => expect(sessions.setArea).toHaveBeenCalledWith('1', { ...HERE, x: HERE.x + 2, y: HERE.y + 3 }));
        await waitFor(() => expect(desk.state).toMatchObject({ task: null, steps: [{ kind: 'moved', id: '1', before: HERE }] }));
    });
});

describe('a session that is resized', () => {
    const handles = () => document.querySelectorAll<HTMLElement>('[data-session-handle]');
    const handle = (side: string) => document.querySelector<HTMLElement>(`[data-session-handle][data-side="${side}"]`)!;

    it('regression: has eight handles with names of their own, and the keyboard sizes it by each', async () => {
        const { sessions } = ground({ kind: 'resize', id: '1' });
        await waitFor(() => expect(handles()).toHaveLength(8));
        expect(new Set([...handles()].map((el) => el.getAttribute('aria-label'))).size).toBe(8);
        fireEvent.keyDown(handle('e'), { key: 'ArrowRight' });
        await waitFor(() => expect(sessions.setArea).toHaveBeenCalledWith('1', { ...HERE, w: 15 }));
        await waitFor(() => expect(sessions.manage.desk.state.busy).toBe(false));
        fireEvent.keyDown(handle('nw'), { key: 'ArrowUp', shiftKey: true });
        await waitFor(() => expect(sessions.setArea).toHaveBeenLastCalledWith('1', { ...HERE, y: HERE.y - 4, h: 14 }));
    });

    it('regression: Done puts the handles away, and opens the chat of one that was just placed', async () => {
        const { desk, sessions } = ground({ kind: 'resize', id: '1', fresh: true });
        await waitFor(() => expect(button(copy.sessionDone)).toBeTruthy());
        fireEvent.click(button(copy.sessionDone));
        expect(desk.state.task).toBeNull();
        expect(sessions.manage.openChat).toHaveBeenCalledWith('1');
    });

    it('a drag inside it moves it', async () => {
        const { sessions, send } = ground({ kind: 'resize', id: '1' }), from = middleOf(HERE), to = { x: from.x + 3, z: from.z };
        send('pointerdown', from); send('pointermove', to); send('pointerup', to);
        await waitFor(() => expect(sessions.setArea).toHaveBeenCalledWith('1', { ...HERE, x: HERE.x + 3 }));
    });

    it('regression: Shift and a click on another session begins to merge the two', () => {
        const { desk, sessions, press } = ground({ kind: 'resize', id: '1' });
        const { stand } = sessions.list[1]!;
        if (stand.on !== 'ground') throw new Error('Launch has no ground');
        press(middleOf(stand.area));
        expect(desk.state.task).toMatchObject({ kind: 'resize' });
        press(middleOf(stand.area), true);
        expect(desk.state.task).toEqual({ kind: 'merge', ids: ['1', '2'], keep: '1' });
    });
});

it('regression: while the second session of a merge is chosen, and while the outline is shown, the ground says what to do', async () => {
    const { desk } = ground({ kind: 'pickMerge', id: '1' });
    await waitFor(() => expect(bar()?.textContent).toContain('Plan'));
    act(() => desk.start({ kind: 'merge', ids: ['1', '2'], keep: '1' }));
    await waitFor(() => expect(bar()?.textContent).toBe(copy.sessionMergeOutline));
});

it('regression: the desk is told that a ground shows its tasks, and when it goes', () => {
    const { desk, view } = ground({ kind: 'pickMerge', id: '1' });
    expect(desk.state.ground).toBe(true);
    view.unmount();
    expect(desk.state.ground).toBe(false);
});
