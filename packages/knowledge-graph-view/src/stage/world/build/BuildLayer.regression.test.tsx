// @vitest-environment jsdom
/** regression: Build on the stage itself: what a press, a drag, its release, Escape and Shift do to what stands on the ground. */
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { Group, Scene } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { bindRig, type Projector, type RigController } from '@builderforce/stage3d/kit';
import { U } from '../../../compute/tasks/placement/levelGeometry';
import type { AgentWorldRow } from '../../../viewSpec/agentWorldTypes';
import type { BuildCarry, BuildMode } from '../../../viewSpec/build/worldBuild';
import { areaOf, managedSessions } from '../../../viewSpec/sessions/managedSessions.test-util';
import { inTheWayOf, middleOf } from '../../../viewSpec/sessions/sessionMoves';
import type { WorldSessions } from '../../../viewSpec/sessions/worldSessions';
import { StageBusContext, type StageBus } from '../../anchor/stageBus';
import { handleTag } from '../../interaction/affordances';
import { groundHeld } from '../../interaction/groundHold';
import { publishStagePick } from '../../interaction/stagePick';
import { WorkspaceSiteContext } from '../hq/siteContext';
import { nearestSpot } from '../sessions/sessionGround';
import { SessionWork } from '../sessions/SessionWork';
import { TOWN_SITES } from '../terrain/townSites';
import type { WorldLayerProps } from '../worldLayers';
import { BuildLayer } from './BuildLayer';
import { COPY, buildTool, handOf, settled } from './buildHand.test-util';

const stage = vi.hoisted(() => ({ three: null as unknown }));
vi.mock('@react-three/fiber', async (original) => ({
    ...(await original<Record<string, unknown>>()),
    useThree: (pick?: (state: unknown) => unknown) => (pick ? pick(stage.three) : stage.three),
}));

/** Pixels to a design unit, and the stage's width, px. */
const PX = 10, WIDTH = 1600;
const projector = { width: WIDTH, height: 900, key: 'k', pxPerWorld: PX / U, project(x: number, _y: number, z: number, out: Float64Array) { out[0] = (x / U) * PX; out[1] = (z / U) * PX; return true; } } as Projector;
const COLORS = { nodeEntity: '#00aa00', errorText: '#aa0000', worldAccent: '#0000aa' };

const MAKE: AgentWorldRow = { id: 'town:make', title: 'Make Town', landmark: 'town', town: { town: 'make', hue: 'areaMake', needs: 0 } };
const TOWN = { x: TOWN_SITES.make.x, z: TOWN_SITES.make.z }, HQ = { x: 0, z: 0 };
/** Open ground with a little room round the town, so that whole units fit. */
const ROOM = nearestSpot({ x: 0, y: 40, w: 20, h: 15 }, inTheWayOf(managedSessions(), []), Infinity)!;
const OPEN = { x: Math.round(ROOM.x + ROOM.w / 2), z: Math.round(ROOM.y + ROOM.h / 2) };
type At = { x: number; z: number };

let unbind = () => undefined as void;
function build(mode: BuildMode = 'object', carry: BuildCarry | null = null, city: object = {}) {
    const host = document.createElement('div'), canvas = document.createElement('canvas'), scene = new Scene(), town = new Group();
    Object.defineProperty(canvas, 'clientWidth', { value: WIDTH });
    host.append(canvas);
    document.body.append(host);
    town.userData = handleTag({ key: MAKE.id, kind: 'door', name: MAKE.title });
    scene.add(town);
    stage.three = { scene, gl: { domElement: canvas }, invalidate: vi.fn() };
    const bus = { projector, placement: null, invalidate: vi.fn(), pick: () => null, onFrame: () => () => undefined, onPlacement: () => () => undefined, ...city } as unknown as StageBus;
    publishStagePick(bus, { objectAt: () => null, groundAt: (x, y) => [(x / PX) * U, (y / PX) * U] });
    unbind = bindRig(bus, { width: WIDTH, height: 900, orbiting: false, motionMs: 0, pxPerWorld: PX / U, current: { cx: 0, cz: 0 }, pointers: null, flyTo: vi.fn() } as unknown as RigController);
    const sessions = managedSessions(), tool = { ...buildTool(mode), carry };
    const { layout, canLayout, editing, places } = handOf({ sessions, places: [MAKE] });
    const site = { places, openPlace: vi.fn(), pickPlace: vi.fn(), sessions, copy: COPY, build: { layout, canLayout, tool }, ...(editing && { editing }) };
    const view = (taken: WorldSessions['taken'] = []) => <StageBusContext.Provider value={bus}><WorkspaceSiteContext.Provider value={taken.length ? { ...site, sessions: { ...sessions, taken } } : site}>
        <BuildLayer {...{ colors: COLORS, world: null, crowd: null, reducedMotion: true } as unknown as WorldLayerProps} />
        <SessionWork bus={bus} sessions={sessions} copy={COPY} />
    </WorkspaceSiteContext.Provider></StageBusContext.Provider>;
    const { rerender } = render(view());
    const send = (type: string, { x, z }: At, shiftKey = false) => {
        const e = new MouseEvent(type, { clientX: x * PX, clientY: z * PX, shiftKey, bubbles: true, cancelable: true });
        Object.defineProperty(e, 'pointerId', { value: 1 });
        act(() => { canvas.dispatchEvent(e); });
    };
    return {
        bus, town, tool, sessions, editing, send, desk: sessions.manage.desk,
        /** Somebody else's session stands there now. */
        takes: (area: WorldSessions['taken'][number]) => rerender(view([area])),
        press: (at: At, shiftKey = false) => { for (const type of ['pointerdown', 'pointerup', 'click']) send(type, at, shiftKey); },
        drag: (from: At, to: At) => { send('pointerdown', from); send('pointermove', to); send('pointerup', to); send('click', to); },
        escape: () => act(() => { fireEvent.keyDown(document.body, { key: 'Escape' }); }),
    };
}

afterEach(() => { cleanup(); unbind(); document.body.replaceChildren(); });

describe('a town that is dragged', () => {
    it('regression: goes with the pointer, and letting go on open ground is one step of the layout', () => {
        const { town, tool, editing, send, bus } = build();
        expect(groundHeld(bus)).toBe(true);
        send('pointerdown', TOWN);
        send('pointermove', OPEN);
        expect(town.position.x).toBeCloseTo((OPEN.x - TOWN.x) * U);
        expect(town.position.z).toBeCloseTo((OPEN.z - TOWN.z) * U);
        expect(tool.change).not.toHaveBeenCalled();
        send('pointerup', OPEN);
        send('click', OPEN);
        expect(tool.change).toHaveBeenCalledOnce();
        expect(settled(tool.change.mock.lastCall)).toEqual([{ things: { 'town:make': { ...OPEN, w: 17.2, d: 11.8 } } }]);
        expect(tool.movedObjects).not.toHaveBeenCalled();
        expect(editing?.move).not.toHaveBeenCalled();
        // The new place comes from the layout: what was drawn on its way is put back.
        expect(town.position.toArray()).toEqual([0, 0, 0]);
    });

    it('regression: over the HQ it is refused in words, and nothing is written', () => {
        const { town, tool, drag } = build();
        drag(TOWN, HQ);
        expect(tool.change).not.toHaveBeenCalled();
        expect(tool.say).toHaveBeenLastCalledWith('Overlaps HQ. Choose green ground.');
        expect(town.position.toArray()).toEqual([0, 0, 0]);
    });

    it('regression: Escape puts it back where it was and leaves Build on; the next one ends Build', () => {
        const { town, tool, send, escape } = build();
        send('pointerdown', TOWN);
        send('pointermove', OPEN);
        escape();
        expect(town.position.toArray()).toEqual([0, 0, 0]);
        expect(tool.leave).not.toHaveBeenCalled();
        send('pointerup', OPEN);
        expect(tool.change).not.toHaveBeenCalled();
        escape();
        expect(tool.leave).toHaveBeenCalledOnce();
    });

    it('regression: a hand that trembles moves nothing', () => {
        const { tool, drag } = build();
        drag(TOWN, { x: TOWN.x + 0.2, z: TOWN.z });
        expect(tool.change).not.toHaveBeenCalled();
    });
});

it('regression: a building of the city is taken by its walls, wherever the ground behind them is', () => {
    const walls = { x: OPEN.x + 30, z: OPEN.z - 20 }, id = 'building:r/a/x';
    const { tool, drag } = build('object', null, {
        placement: { level: { level: 'world' }, cityGround: [{ id, name: 'x.ts', ...OPEN, w: 1, d: 1, key: 'x' }] }, keys: ['other', 'x'],
        pick: (x: number, y: number) => (x === walls.x * PX && y === walls.z * PX ? { kind: 'mark', slot: 1 } : null),
    });
    drag(walls, { x: walls.x + 2, z: walls.z });
    expect(tool.change).toHaveBeenCalledOnce();
    expect(settled(tool.change.mock.lastCall![0])).toEqual({ things: { [id]: { x: OPEN.x + 2, z: OPEN.z, w: 1, d: 1 } } });
});

it('regression: what "Move here" has in hand is put down by a click on the ground, in one step, and a refused spot keeps it in hand', () => {
    const { tool, press } = build('object', { kind: 'row', id: 'town:make' });
    press(HQ);
    expect(tool.change).not.toHaveBeenCalled();
    expect(tool.say).toHaveBeenLastCalledWith('Overlaps HQ. Choose green ground.');
    expect(tool.carried).not.toHaveBeenCalled();
    press(OPEN);
    expect(tool.change).toHaveBeenCalledOnce();
    expect(settled(tool.change.mock.lastCall![0])).toEqual({ things: { 'town:make': { ...OPEN, w: 17.2, d: 11.8 } } });
    expect(tool.carried).toHaveBeenCalledOnce();
});

it('regression: what waits for its spot is judged again when the ground under it is taken meanwhile', () => {
    const { tool, press, takes } = build('object', { kind: 'row', id: 'town:make' });
    takes({ x: OPEN.x - 7, y: OPEN.z - 5, w: 14, h: 10 });
    press(OPEN);
    expect(tool.change).not.toHaveBeenCalled();
    expect(tool.say).toHaveBeenLastCalledWith('Overlaps a session you are not in. Choose green ground.');
});

describe('a session', () => {
    it('regression: a click gives it its handles, and Shift with a click on another one begins to merge the two', () => {
        const { desk, sessions, tool, press } = build('session');
        press(middleOf(areaOf(sessions, '1')));
        expect(desk.state.task).toEqual({ kind: 'resize', id: '1' });
        press(middleOf(areaOf(sessions, '2')), true);
        expect(desk.state.task).toEqual({ kind: 'merge', ids: ['1', '2'], keep: '1' });
        expect(sessions.setArea).not.toHaveBeenCalled();
        expect(tool.change).not.toHaveBeenCalled();
    });

    it('a click without Shift on another one gives that one its handles', () => {
        const { desk, sessions, press } = build('session');
        press(middleOf(areaOf(sessions, '1')));
        press(middleOf(areaOf(sessions, '2')));
        expect(desk.state.task).toEqual({ kind: 'resize', id: '2' });
    });
});
