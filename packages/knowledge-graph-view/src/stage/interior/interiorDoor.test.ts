// @vitest-environment jsdom
/** Zooming into an object and out of it, and the double-click: what goes in, and what stays the camera's. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { bindRig, type Projector } from '@builderforce/stage3d/kit';
import type { StageBus } from '../anchor/stageBus';
import { barActions, routeOf, type ActionPorts, type Target } from '../interaction/affordances';
import { target } from '../interaction/targetFixture';
import { bindInteriorDoor, viewShare, ZOOM_THROUGH_PX } from './interiorDoor';

const rig = { pxPerWorld: 10, userMoved: false };

const card = target('card', { key: 'object:mail', ref: 'object:mail', source: 'place', min: [0, 0, 0], max: [10, 1, 10] });
/** Ground units to px, seen from straight above. */
const projector = { width: 800, height: 600, project(x: number, _y: number, z: number, out: number[]) { out[0] = x * rig.pxPerWorld; out[1] = z * rig.pxPerWorld; return true; } } as unknown as Projector;

function setup({ city = false, leave }: { city?: boolean; leave?: () => void } = {}) {
    const box = document.createElement('div'), canvas = document.createElement('canvas');
    box.append(canvas);
    const camera = vi.fn(), enter = vi.fn(), on = { under: card as Target | null, walk: false };
    box.addEventListener('wheel', camera);
    const bus = { projector, placement: {}, selectFloor: city ? vi.fn() : null } as unknown as StageBus;
    bindRig(bus, rig as never);
    const door = { can: (id: string) => id === 'object:mail', enter, ...(leave && { leave }) };
    bindInteriorDoor(box, canvas, bus, () => ({ door, objectAt: () => on.under, walking: () => on.walk }));
    const wheel = (deltaY: number, init: WheelEventInit = {}) => canvas.dispatchEvent(new WheelEvent('wheel', { deltaY, bubbles: true, cancelable: true, ...init }));
    const double = () => canvas.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    return { on, enter, camera, wheel, double };
}

beforeEach(() => { rig.pxPerWorld = 10; rig.userMoved = false; });

describe('zooming in', () => {
    it('regression: an object that fills the view opens after a deliberate push, not on the first notch', () => {
        const s = setup();
        rig.pxPerWorld = 50;
        expect(viewShare(projector, card)).toBeGreaterThan(0.6);
        s.wheel(-100);
        expect(s.enter).not.toHaveBeenCalled();
        s.wheel(-ZOOM_THROUGH_PX);
        expect(s.enter).toHaveBeenCalledWith('object:mail');
    });

    it('a far object is zoomed to, not entered, until the camera can come no closer', () => {
        const s = setup();
        for (const scale of [10, 12, 14, 16]) { rig.pxPerWorld = scale; s.wheel(-100); }
        expect(s.enter).not.toHaveBeenCalled();
        for (let i = 0; i < 3; i++) s.wheel(-100);
        expect(s.enter).toHaveBeenCalledTimes(1);
        // The camera had every one of those gestures too.
        expect(s.camera).toHaveBeenCalledTimes(7);
    });

    it('regression: in the code city the object under the pointer takes the gesture, and the code is not drilled', () => {
        const s = setup({ city: true });
        s.wheel(-100);
        expect(s.enter).toHaveBeenCalledWith('object:mail');
        expect(s.camera).not.toHaveBeenCalled();
        s.on.under = null;
        s.wheel(-100);
        expect(s.camera).toHaveBeenCalledTimes(1);
    });

    it('leaves the ground, an object with no inside, a walk and a sideways scroll to the camera', () => {
        const s = setup({ city: true });
        s.on.under = target('kiosk', { source: 'place', ref: 'canvas:app' });
        s.wheel(-100);
        s.double();
        s.on.under = card;
        s.wheel(-100, { shiftKey: true });
        s.on.walk = true;
        s.wheel(-100);
        s.double();
        expect(s.enter).not.toHaveBeenCalled();
        expect(s.camera).toHaveBeenCalledTimes(3);
    });
});

describe('the other ways', () => {
    it('a double-click goes inside', () => {
        const s = setup();
        s.double();
        expect(s.enter).toHaveBeenCalledWith('object:mail');
    });

    it('regression: inside, zooming out leaves only once the whole of it is in view', () => {
        const leave = vi.fn();
        const s = setup({ leave });
        rig.userMoved = true;
        s.wheel(0.5);
        rig.pxPerWorld = 30;
        for (let i = 0; i < 4; i++) s.wheel(100);
        expect(leave).not.toHaveBeenCalled();
        rig.pxPerWorld = 10;
        for (let i = 0; i < 3; i++) s.wheel(100);
        expect(leave).toHaveBeenCalledTimes(1);
    });
});

describe('the Enter action', () => {
    const interior = { can: (id: string) => id === 'object:mail', enter: vi.fn() };
    const ports: ActionPorts = { openPlace: vi.fn(), interior };

    it('regression: a board object has Enter beside Open, and it goes inside instead of opening', () => {
        expect(barActions(card, ports)).toEqual(['open', 'enter']);
        routeOf('enter', card, ports)!();
        expect(interior.enter).toHaveBeenCalledWith('object:mail');
        expect(ports.openPlace).not.toHaveBeenCalled();
    });

    it('an object with no inside, or a host that registers none, offers only Open', () => {
        expect(barActions({ ...card, ref: 'object:other' }, ports)).toEqual(['open']);
        expect(barActions(card, { openPlace: vi.fn() })).toEqual(['open']);
    });

    it('inside, a part is opened and one with parts of its own is entered', () => {
        const marks: ActionPorts = { selectMark: vi.fn(), enterMark: vi.fn() };
        expect(barActions(target('part', { source: 'mark' }), marks)).toEqual(['open']);
        expect(barActions(target('partRoom', { source: 'mark' }), marks)).toEqual(['enter']);
    });
});
