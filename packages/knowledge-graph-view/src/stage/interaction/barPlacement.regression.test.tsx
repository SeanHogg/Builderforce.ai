// @vitest-environment jsdom
/** Where the picked object's bar goes: never over the object's own grips, and never under the panel its click opened. */
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { BoxGeometry, Group, Mesh } from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Projector } from '@builderforce/stage3d/kit';
import { U } from '../../compute/tasks/placement/levelGeometry';
import { AGENT_WORLD_COPY_EN as copy } from '../../viewSpec/agentWorldCopy';
import type { AgentWorldRow } from '../../viewSpec/agentWorldTypes';
import { StageBus } from '../anchor/stageBus';
import { FieldGrips, type FieldGripPorts } from '../world/field/FieldGrips';
import { fieldObjects } from '../world/field/fieldObjects';
import { fieldPreviewOf } from '../world/field/fieldPreview';
import { placeHandle } from '../world/placeHandle';
import { ActionBar } from './ActionBar';
import { gripSpotsOf, publishGripSpots } from './gripSpots';
import { placeBar } from './handleLayout';
import { InteractionDom } from './InteractionDom';
import { target } from './targetFixture';
import { tagTargets } from './targets';

const BAR = { width: 414, height: 42 }, SIZE = 32;
const STAGE = { left: 0, top: 56, right: 920, bottom: 512 };
/** The grips of the live check's frame, just put down and after it grew (px in the stage's box). */
const PLACED = [[487, 408], [551, 490], [494, 453], [441, 418], [480, 367], [516, 321], [567, 350], [620, 381], [587, 433], [559, 416]].map(([x, y]) => ({ x: x!, y: y! }));

const covered = (at: { left: number; bottom: number }, grips: readonly { x: number; y: number }[]) => grips.filter((g) =>
    Math.abs(g.x - at.left) < BAR.width / 2 + SIZE / 2 && g.y + SIZE / 2 > at.bottom - BAR.height && g.y - SIZE / 2 < at.bottom);

describe('regression: the bar leaves every grip free to press', () => {
    it('regression: over the grips of a frame just put down, where it used to cover its top and left ones', () => {
        const anchor = { x: 532, y: 384 };
        expect(covered({ left: anchor.x, bottom: anchor.y }, PLACED).length).toBeGreaterThan(0);
        const at = placeBar(anchor, BAR, STAGE, PLACED, SIZE);
        expect(covered(at, PLACED)).toEqual([]);
        expect(at.bottom).toBeLessThan(321 - SIZE / 2);
    });

    it('regression: under them when there is no room above, and between them when the object fills the stage', () => {
        const high = PLACED.map(({ x, y }) => ({ x, y: y - 240 }));
        const under = placeBar({ x: 532, y: 144 }, BAR, STAGE, high, SIZE);
        expect(covered(under, high)).toEqual([]);
        expect(under.bottom - BAR.height).toBeGreaterThan(250 + SIZE / 2);

        const filling = [[300, 70], [500, 70], [700, 70], [300, 280], [700, 280], [300, 500], [500, 500], [700, 500]].map(([x, y]) => ({ x: x!, y: y! }));
        const inside = placeBar({ x: 500, y: 60 }, BAR, STAGE, filling, SIZE);
        expect(covered(inside, filling)).toEqual([]);
        expect(inside.bottom).toBeLessThanOrEqual(STAGE.bottom);
        expect(inside.bottom - BAR.height).toBeGreaterThanOrEqual(STAGE.top);
    });

    it('with no grips it stays over the object', () => {
        expect(placeBar({ x: 400, y: 288 }, BAR, STAGE, [], 0)).toEqual({ left: 400, bottom: 288 });
    });

    it('regression: the grips are asked for in the projection that is drawn, and only for the picked object', () => {
        const bus = new StageBus(), invalidate = vi.spyOn(bus, 'invalidate');
        const withdraw = publishGripSpots(bus, 'frame', (projector) => ({ size: SIZE, at: [{ x: projector.width, y: 0 }] }));
        expect(invalidate).toHaveBeenCalledTimes(1);
        expect(gripSpotsOf(bus, 'frame', { width: 640 } as Projector).at).toEqual([{ x: 640, y: 0 }]);
        expect(gripSpotsOf(bus, 'note', { width: 640 } as Projector).at).toEqual([]);
        withdraw();
        expect(gripSpotsOf(bus, 'frame', { width: 640 } as Projector).at).toEqual([]);
    });
});

describe('regression: the field\'s grips and the bar of one object, on one stage', () => {
    /** 10 px per design unit; `key` is the camera's. */
    const viewOf = (key: string, shift = 0) => ({ width: 1040, height: 512, key, pxPerWorld: 10 / U, project: vi.fn((x: number, _y: number, z: number, out: Float64Array) => { out[0] = (x / U) * 10 + shift; out[1] = (z / U) * 10; return true; }) }) as unknown as Projector;
    /** Layout reads so far. */
    let measured = 0;
    beforeEach(() => {
        vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: Element) { measured += 1; return this.classList.contains('aw-grip') ? SIZE : this.classList.contains('aw-actbar') ? 42 : 0; });
        vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (this: Element) { measured += 1; return this.classList.contains('aw-actbar') ? 300 : 0; });
    });
    afterEach(() => { cleanup(); vi.restoreAllMocks(); });

    /** One fenced area on the field, as its layer tags it and as the host has it selected. The bar is mounted first, as the layers are. */
    const stand = () => {
        const row: AgentWorldRow = { id: 'object:frame-1', title: 'Plan', landmark: 'frame', object: { x: 40, z: 30, width: 20, depth: 10, resizable: { width: 2, depth: 1, allSides: true } } };
        const object = new Group(), body = new Mesh(new BoxGeometry(20 * U, U, 10 * U));
        object.userData = placeHandle(row);
        body.position.set(40 * U, 0, 30 * U);
        object.add(body);
        const scene = new Group().add(object);
        scene.updateMatrixWorld(true);
        const [picked] = tagTargets(scene, [row]);
        const bus = new StageBus(), objects = fieldObjects([row]);
        bus.frame(viewOf('a'));
        render(<><ActionBar bus={bus} copy={copy} ports={{ openPlace: vi.fn() }} target={picked!} live={() => picked!} focusFirst={false} onClose={vi.fn()} />
            <FieldGrips bus={bus} copy={copy} objects={objects} selected={[row.id]} designing={false} hidden={false} armed={null} preview={fieldPreviewOf(bus)} ports={{} as FieldGripPorts} /></>);
        const at = (el: HTMLElement) => ({ x: parseFloat(el.style.left), y: parseFloat(el.style.top) });
        const overlapped = () => {
            const bar = at(screen.getByTestId('aw-actbar'));
            return [...document.querySelectorAll<HTMLElement>('.aw-grip')].map(at).filter((g) => Math.abs(g.x - bar.x) < 150 + SIZE / 2 && g.y + SIZE / 2 > bar.y - 42 && g.y - SIZE / 2 < bar.y);
        };
        return { bus, picked: picked!, row, overlapped };
    };

    it('regression: the key the grips are published under is the one the bar asks for, so the bar leaves them free', () => {
        const { bus, picked, row, overlapped } = stand(), view = viewOf('b', 30);
        expect(picked.key).toBe(row.id);
        bus.frame(view);
        expect(gripSpotsOf(bus, picked.key, view).at).toHaveLength(document.querySelectorAll('.aw-grip').length);
        expect(overlapped()).toEqual([]);
    });

    it('regression: one frame works the grips out once for both, and a still one measures and moves nothing', () => {
        const { bus, picked } = stand(), view = viewOf('b', 30), bar = screen.getByTestId('aw-actbar');
        bus.frame(view);
        const spots = gripSpotsOf(bus, picked.key, view), left = bar.style.left;
        const before = measured;
        vi.mocked(view.project).mockClear();
        bar.style.left = '1px';
        bus.frame(view);
        expect(gripSpotsOf(bus, picked.key, view)).toBe(spots);
        expect(view.project).toHaveBeenCalledTimes(1); // the bar's own anchor
        expect(bar.style.left).toBe('1px');
        bus.frame(viewOf('c', 60));
        expect(parseFloat(bar.style.left)).toBe(parseFloat(left) + 30);
        expect(measured).toBe(before);
    });
});

describe('regression: the bar keeps to the same free stage as the grips', () => {
    afterEach(() => { cleanup(); vi.restoreAllMocks(); });

    it.each(['place', 'agent'] as const)('regression: on a phone the bar of a %s is under the top bar\'s rows and over what covers the foot', (source) => {
        const PHONE = { width: 360, height: 405 }, TALL = 101, FOOT = 62;
        const rows: Record<string, DOMRect> = { 'aw-hud-slot': new DOMRect(36, 12, 266, 104), 'aw-modes': new DOMRect(36, 120, 142, 46), 'aw-interaction__layer': new DOMRect(0, 0, PHONE.width, PHONE.height) };
        vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) { return rows[this.className] ?? new DOMRect(); });
        vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (this: Element) { return this.className === 'aw-actbar' ? 256 : 0; });
        vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: Element) { return this.className === 'aw-actbar' ? TALL : 0; });
        const real = window.getComputedStyle.bind(window);
        vi.spyOn(window, 'getComputedStyle').mockImplementation((el, pseudo) => (el.className === 'aw-interaction__layer' ? { paddingBottom: `${FOOT}px` } as CSSStyleDeclaration : real(el, pseudo)));
        const viewAt = (y: number) => ({ ...PHONE, key: `y${y}`, pxPerWorld: 1, project(_x: number, _y: number, _z: number, out: Float64Array) { out[0] = 180; out[1] = y; return true; } }) as Projector;
        const bus = new StageBus(), card = target(source === 'agent' ? 'agent' : 'card', { source });
        bus.frame(viewAt(250));
        render(<div className="aw-stage"><div className="aw-topbar"><div className="aw-hud-slot" /><div className="aw-modes" /></div><div className="aw-interaction"><div className="aw-interaction__layer">
            <ActionBar bus={bus} copy={copy} ports={{ openPlace: vi.fn() }} target={card} live={() => card} focusFirst={false} onClose={vi.fn()} /></div></div></div>);
        for (const y of [5, 120, 250, 400]) {
            bus.frame(viewAt(y));
            // An agent's bar hangs from its point, any other stands on it.
            const at = parseFloat(screen.getByTestId('aw-actbar').style.top), top = source === 'agent' ? at : at - TALL;
            expect(top, `object at ${y}`).toBeGreaterThanOrEqual(166);
            expect(top + TALL, `object at ${y}`).toBeLessThanOrEqual(PHONE.height - FOOT);
        }
    });
});

describe('regression: the bar stands beside an open panel', () => {
    const sizes: Record<string, number> = { 'aw-stage': 1040, 'aw-drawer': 656, 'aw-actbar': 300 };
    const width = function (this: Element) { return sizes[this.className] ?? 0; };
    beforeEach(() => {
        vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(width);
        vi.spyOn(Element.prototype, 'clientWidth', 'get').mockImplementation(width);
    });
    afterEach(() => { cleanup(); vi.restoreAllMocks(); });

    const viewOf = () => ({ width: sizes['aw-stage']!, height: 512, key: 'k', pxPerWorld: 1, project(_x: number, _y: number, _z: number, out: Float64Array) { out[0] = 420; out[1] = 300; return true; } }) as Projector;
    const open = (panel = true) => {
        const bus = new StageBus(), card = target('card', { source: 'place' });
        bus.frame(viewOf());
        render(<div className="aw-stage">{panel ? <div className="aw-drawer" /> : null}<div className="aw-interaction">
            <ActionBar bus={bus} copy={copy} ports={{ openPlace: vi.fn() }} target={card} live={() => card} focusFirst={false} onClose={vi.fn()} /></div></div>);
        return { bus, bar: screen.getByTestId('aw-actbar') };
    };
    const draw = () => open().bar;
    const sized = (over: Record<string, number>, run: () => void) => {
        const was = { ...sizes };
        Object.assign(sizes, over);
        try { run(); } finally { Object.assign(sizes, was); }
    };

    it('regression: a narrow stage (an editor\'s 600 px, where the panel is 400) has the bar right of the panel too', () => {
        sized({ 'aw-stage': 600, 'aw-drawer': 400, 'aw-actbar': 120 }, () => {
            const bar = draw();
            expect(bar.style.getPropertyValue('--aw-covered')).toBe('400px');
            expect(parseFloat(bar.style.left) - 60).toBeGreaterThanOrEqual(400);
            expect(parseFloat(bar.style.left) + 60).toBeLessThanOrEqual(540);
        });
    });

    it('regression: a panel that leaves only a strip of the stage hides the bar, and a keyboard pick goes to the stage', async () => {
        const was = { ...sizes };
        Object.assign(sizes, { 'aw-stage': 360, 'aw-drawer': 328 });
        try {
            const bus = new StageBus(), card = target('card', { source: 'place' });
            bus.frame(viewOf());
            render(<div className="aw-stage"><div className="aw-drawer" /><div><canvas tabIndex={0} /><div className="aw-interaction">
                <ActionBar bus={bus} copy={copy} ports={{ openPlace: vi.fn() }} target={card} live={() => card} focusFirst onClose={vi.fn()} /></div></div></div>);
            const bar = screen.getByTestId('aw-actbar');
            expect(bar.hidden).toBe(true);
            expect(bar.style.getPropertyValue('--aw-covered')).toBe('0px');
            await waitFor(() => expect(document.activeElement).toBe(document.querySelector('canvas')));
        } finally { Object.assign(sizes, was); }
    });

    it('regression: a bar that changes width where it stands is placed again, with no camera move', () => {
        const observers = new Set<{ cb: ResizeObserverCallback; on: Set<Element> }>();
        vi.stubGlobal('ResizeObserver', class {
            private readonly own: { cb: ResizeObserverCallback; on: Set<Element> };
            constructor(cb: ResizeObserverCallback) { this.own = { cb, on: new Set() }; observers.add(this.own); }
            observe(el: Element) { this.own.on.add(el); }
            unobserve(el: Element) { this.own.on.delete(el); }
            disconnect() { this.own.on.clear(); }
        });
        const report = (el: Element) => { for (const { cb, on } of observers) if (on.has(el)) cb([{ target: el } as unknown as ResizeObserverEntry], {} as ResizeObserver); };
        try {
            const { bus, bar } = open(), view = viewOf();
            report(bar); // the observe itself
            bus.frame(view);
            expect(parseFloat(bar.style.left) - 150).toBe(664);
            sized({ 'aw-actbar': 200 }, () => {
                report(bar);
                bus.frame(view);
                expect(parseFloat(bar.style.left) - 100).toBe(664);
            });
        } finally { cleanup(); vi.unstubAllGlobals(); }
    });

    it('regression: a panel that comes after the bar is measured when it comes, and again when it goes', async () => {
        const { bus, bar } = open(false), stage = bar.closest('.aw-stage')!, panel = document.createElement('div');
        panel.className = 'aw-drawer';
        expect(parseFloat(bar.style.left)).toBe(420);
        stage.append(panel);
        await waitFor(() => expect(bar.style.getPropertyValue('--aw-covered')).toBe('656px'));
        bus.frame(viewOf());
        expect(parseFloat(bar.style.left) - 150).toBeGreaterThanOrEqual(656);
        panel.remove();
        await waitFor(() => expect(bar.style.getPropertyValue('--aw-covered')).toBe('0px'));
    });

    it('regression: the object still selected has its bar again when the room panel closes', () => {
        const bus = new StageBus(), card = target('card', { source: 'place' }), nothing = vi.fn();
        bus.frame(viewOf());
        const world = (mode: 'look' | 'design') => <div className="aw-stage">{mode === 'design' ? <div className="aw-drawer" /> : null}<div className="aw-interaction">
            <InteractionDom bus={bus} copy={copy} ports={{ openPlace: nothing }} roster={[card]} live={() => [card]} picked={{ key: card.key, how: 'pointer' }} hover={null} over={null} focus={null}
                mode={mode} pointer={() => null} groundAt={() => null} onPick={nothing} onOver={nothing} onFocusKey={nothing} onClear={nothing} /></div></div>;
        const { rerender } = render(world('look'));
        expect(screen.getByTestId('aw-actbar').hidden).toBe(false);
        rerender(world('design'));
        expect(screen.queryByTestId('aw-actbar')).toBeNull();
        // Closing the panel puts the World back to Look.
        rerender(world('look'));
        bus.frame(viewOf());
        const bar = screen.getByTestId('aw-actbar');
        // A new bar, which no panel ever covered: nothing is written on it, and its stylesheet reads that as 0.
        expect(bar.style.getPropertyValue('--aw-covered')).toBe('');
        expect(bar.hidden).toBe(false);
        expect(parseFloat(bar.style.left)).toBe(420);
        expect(nothing).not.toHaveBeenCalled();
    });

    it('regression: an object whose point the panel covers keeps its whole bar right of the panel', () => {
        const bar = draw();
        expect(parseFloat(bar.style.left) - 150).toBeGreaterThanOrEqual(656);
        expect(bar.style.getPropertyValue('--aw-covered')).toBe('656px');
    });

    it('a phone\'s panel covers the whole World, so nothing moves aside for it', () => {
        sizes['aw-stage'] = 360;
        expect(draw().style.getPropertyValue('--aw-covered')).toBe('0px');
        sizes['aw-stage'] = 1040;
    });
});
