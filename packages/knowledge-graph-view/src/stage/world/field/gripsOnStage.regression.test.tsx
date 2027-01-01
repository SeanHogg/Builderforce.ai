// @vitest-environment jsdom
/** The grips of an object larger than the stage: all of them whole on the free stage, each with its own spot. */
import type { ReactElement } from 'react';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { baseDeclarations } from '../../../testCss';
import SIGN_CSS from '../../../viewSpec/siteSign.css?raw';
import type { Target } from '../../interaction/affordances';
import { DesignGrips } from '../../interaction/DesignGrips';
import { fitHandles, gripRects } from '../../interaction/handleLayout';
import GRIP_CSS from '../../interaction/interaction.css?raw';
import { target } from '../../interaction/targetFixture';
import type { Projector } from '@builderforce/stage3d/kit';
import { U } from '../../../compute/tasks/placement/levelGeometry';
import { AGENT_WORLD_COPY_EN as copy } from '../../../viewSpec/agentWorldCopy';
import { StageBus } from '../../anchor/stageBus';
import { gripSpotsOf } from '../../interaction/gripSpots';
import { DRAWER_STRIP_PX, HUD_PX, RAIL_PX } from '../signs/keepOnStage';
import { FieldGrips, type FieldGripPorts } from './FieldGrips';
import { fieldObjects } from './fieldObjects';
import { fieldPreviewOf } from './fieldPreview';
import { keepGrips } from './fieldScreen';

const SIZE = 32;
/** The stage of the live check (1280 x 800 window), 10 px per design unit. */
const view = { width: 1040, height: 452, key: 'a', pxPerWorld: 10 / U, project(x: number, _y: number, z: number, out: Float64Array) { out[0] = (x / U) * 10; out[1] = (z / U) * 10; return true; } } as Projector;

/** The grips' centres for one selected object, as written to the page. */
function grips(object: { x: number; z: number; width: number; depth: number; resizable: { width: number; depth: number; allSides?: true } }, around = (stage: ReactElement) => stage) {
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(() => SIZE);
    const bus = new StageBus(), objects = fieldObjects([{ id: 'a', title: 'The a', object }]);
    bus.frame(view);
    render(around(<FieldGrips bus={bus} copy={copy} objects={objects} selected={['a']} designing={false} hidden={false} armed={null} preview={fieldPreviewOf(bus)} ports={{} as FieldGripPorts} />));
    bus.frame({ ...view, key: 'b' });
    const at = [...document.querySelectorAll<HTMLElement>('.aw-grip')].filter((el) => !el.hidden).map((el) => ({ x: parseFloat(el.style.left), y: parseFloat(el.style.top) }));
    return { at, published: gripSpotsOf(bus, 'a', { ...view, key: 'b' }).at };
}
/** The bar's spots come in the order they were placed, the page's in the order they are reached by Tab. */
const inOrder = (at: readonly { x: number; y: number }[]) => [...at].sort((a, b) => a.x - b.x || a.y - b.y);
const inside = ({ x, y }: { x: number; y: number }) =>
    x - SIZE / 2 >= DRAWER_STRIP_PX && x + SIZE / 2 <= view.width - RAIL_PX && y - SIZE / 2 >= HUD_PX && y + SIZE / 2 <= view.height;
const apart = (at: readonly { x: number; y: number }[]) => at.every((p, i) => at.slice(i + 1).every((q) => Math.abs(p.x - q.x) >= SIZE || Math.abs(p.y - q.y) >= SIZE));

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('regression: the grips of a big object stay on the stage', () => {
    it('regression: the resize grip past the stage\'s lower right corner is held inside it, whole', () => {
        const { at, published } = grips({ x: 80, z: 30, width: 60, depth: 40, resizable: { width: 2, depth: 1 } });
        expect(at).toHaveLength(3);
        expect(at.filter((spot) => !inside(spot))).toEqual([]);
        expect(apart(at)).toBe(true);
        expect(inOrder(published)).toEqual(inOrder(at));
    });

    it('regression: an area resized from all sides and larger than the stage keeps its ten grips inside and apart', () => {
        const { at } = grips({ x: 50, z: 22, width: 160, depth: 90, resizable: { width: 2, depth: 1, allSides: true } });
        expect(at).toHaveLength(10);
        expect(at.filter((spot) => !inside(spot))).toEqual([]);
        expect(apart(at)).toBe(true);
    });

    it('leaves grips that are all inside and apart as they are, and does no work for them', () => {
        const wanted = [{ x: 400, y: 200 }, { x: 440, y: 210 }];
        expect(keepGrips(wanted, SIZE, view)).toBe(wanted);
    });
});

describe('regression: no grip lies under or over something else', () => {
    it('regression: the grips of a small object part, so each can be pressed', () => {
        const { at } = grips({ x: 50, z: 22, width: 3, depth: 2, resizable: { width: 2, depth: 1, allSides: true } });
        expect(at).toHaveLength(10);
        expect(apart(at)).toBe(true);
        const close = keepGrips([{ x: 400, y: 200 }, { x: 410, y: 210 }], SIZE, view) as { x: number; y: number }[];
        expect(close[0]).toEqual({ x: 400, y: 200 });
        expect(apart(close)).toBe(true);
    });

    it('regression: a stage too short for all of them keeps the corners and leaves out the edges', () => {
        // Room for three grips across and two down, in the order `FieldGrips` gives them: corners, move and connect, edges.
        const stage = { width: DRAWER_STRIP_PX + RAIL_PX + 3 * SIZE, height: HUD_PX + 2 * SIZE };
        const corners = [{ x: 400, y: 400 }, { x: -50, y: 400 }, { x: -50, y: -50 }, { x: 400, y: -50 }], middle = { x: 90, y: 90 };
        const at = keepGrips([...corners, middle, middle, middle, middle, middle, middle], SIZE, stage);
        const shown = at.filter((spot) => spot !== null);
        // The corners, and the grip that moves it.
        expect(at.slice(0, 5)).not.toContain(null);
        expect(at.slice(6)).toEqual([null, null, null, null]);
        expect(apart(shown)).toBe(true);
    });

    it('regression: on a phone they keep off the second row of the top bar and off the bars over the foot of the stage', () => {
        // The stage of the live check at 360 x 740 with the questions out: two rows on top, the object bar over the lowest 62 px.
        const stage = { width: 360, height: 405 }, rows = [{ x0: 36, x1: 302, y0: 12, y1: 116 }, { x0: 36, x1: 178, y0: 120, y1: 166 }], foot = { x0: 0, x1: 360, y0: 343, y1: 405 };
        const at = keepGrips([{ x: 200, y: 100 }, { x: 60, y: 140 }, { x: 200, y: 395 }], 44, stage, [...rows, foot]);
        for (const spot of at) for (const box of [...rows, foot]) {
            expect(spot).not.toBeNull();
            expect(spot!.x + 22 > box.x0 && spot!.x - 22 < box.x1 && spot!.y + 22 > box.y0 && spot!.y - 22 < box.y1).toBe(false);
        }
    });

    it('regression: the top bar\'s rows and the foot the host names are measured from the page', () => {
        const box = (left: number, top: number, width: number, height: number) => ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) });
        vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
            return this.classList.contains('aw-modes') ? box(36, 120, 400, 46) : this.classList.contains('aw-grips') ? box(0, 0, view.width, view.height) : box(0, 0, 0, 0);
        });
        const real = window.getComputedStyle.bind(window);
        vi.spyOn(window, 'getComputedStyle').mockImplementation((el, pseudo) => (el.classList.contains('aw-grips') ? { paddingBottom: '62px' } as CSSStyleDeclaration : real(el, pseudo)));
        const { at } = grips({ x: 20, z: 30, width: 20, depth: 30, resizable: { width: 2, depth: 1, allSides: true } }, (stage) => <div className="aw-stage"><div className="aw-topbar"><div className="aw-modes" /></div>{stage}</div>);
        expect(at).toHaveLength(10);
        expect(at.filter(({ x, y }) => x - SIZE / 2 < 436 && y - SIZE / 2 < 166 && y + SIZE / 2 > 120)).toEqual([]);
        expect(at.filter(({ y }) => y + SIZE / 2 > view.height - 62)).toEqual([]);
    });

    it('regression: another object\'s badge gives way to the grips of the selected one', () => {
        const spot = { key: 'b', x: 300, y: 300, verbWidth: 64, asked: false }, near = { ...view, height: 452 };
        const [alone] = fitHandles([spot], near), y = alone!.top - 6;
        const [beside] = fitHandles([spot], near, gripRects([{ x: 300, y }], SIZE));
        expect(beside === undefined || beside.top <= y - SIZE / 2 || beside.top - SIZE >= y + SIZE / 2).toBe(true);
    });

    it('regression: in Design what is selected keeps its grips, and the grip of anything under them is not shown', () => {
        vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(() => SIZE);
        // The frame stands from (400, 170) to (600, 270) px; a piece under each of its lower corners, and one away from it.
        const objects = fieldObjects([{ id: 'a', title: 'The a', object: { x: 50, z: 22, width: 20, depth: 10, resizable: { width: 2, depth: 1 } } }]);
        const piece = (key: string, x: number) => target('furniture', { key, min: [(x - 1) * U, 0, 26 * U], max: [(x + 1) * U, 1, 28 * U], tag: { key, kind: 'furniture', name: key, move: vi.fn() } });
        const pieces = [piece('left', 40), piece('right', 60), piece('away', 80)], bus = new StageBus(), preview = fieldPreviewOf(bus);
        bus.frame(view);
        const stage = (selected: string[], picked: Target | null) => <>
            <DesignGrips bus={bus} copy={copy} ports={{}} targets={pieces} live={() => pieces} designing picked={picked} groundAt={() => null} onPick={vi.fn()} />
            <FieldGrips bus={bus} copy={copy} objects={objects} selected={selected} designing hidden={false} armed={null} preview={preview} ports={{} as FieldGripPorts} /></>;
        const shown = () => [...document.querySelectorAll<HTMLElement>('.aw-grip')].filter((el) => !el.hidden && !('yields' in el.dataset)).map((el) => el.dataset.grip ?? el.dataset.fieldGrip);
        const marked = () => ['aw-grips', 'aw-field-grips'].filter((id) => screen.getByTestId(id).hasAttribute('data-selected'));
        const { rerender } = render(stage(['a'], null));
        bus.frame({ ...view, key: 'b' });
        expect(shown()).toEqual(['away', 'move', 'resize', 'connect']);
        expect(marked()).toEqual(['aw-field-grips']);
        // Out of sight, and still a Tab stop that is seen while the keyboard is on it.
        const under = document.querySelector<HTMLElement>('[data-grip="left"]')!;
        expect(under.hidden).toBe(false);
        expect(under.style.left).toBe('400px');
        under.focus();
        expect(document.activeElement).toBe(under);
        expect(baseDeclarations(GRIP_CSS, '.aw-grip[data-yields]:not(:focus-visible)')).toBe('clip-path:inset(50%);');
        expect(baseDeclarations(GRIP_CSS, '.aw-grip[data-yields]:focus-visible')).toBe('z-index:1;');
        rerender(stage([], pieces[0]!));
        bus.frame({ ...view, key: 'c' });
        expect(shown()).toEqual(['left', 'right', 'away']);
        // The docked site sign goes under a picked piece's grip too (siteSign.css).
        expect(marked()).toEqual(['aw-grips']);
        rerender(stage([], pieces[2]!));
        bus.frame({ ...view, key: 'd' });
        expect(shown()).toContain('move');
    });

    it('regression: a piece of the top bar that moves without changing size is seen, and no frame measures it for nothing', async () => {
        const box = (left: number, top: number, width: number, height: number) => new DOMRect(left, top, width, height);
        let modes = box(36, 12, 200, 40), reads = 0;
        vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
            if (this.classList.contains('aw-modes')) { reads++; return modes; }
            return this.classList.contains('aw-grips') ? box(0, 0, view.width, view.height) : box(0, 0, 0, 0);
        });
        vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(() => SIZE);
        const bus = new StageBus(), objects = fieldObjects([{ id: 'a', title: 'The a', object: { x: 50, z: 22, width: 20, depth: 10 } }]);
        bus.frame(view);
        render(<div className="aw-stage"><div className="aw-topbar"><button hidden data-testid="pill" /><div className="aw-modes" /></div>
            <FieldGrips bus={bus} copy={copy} objects={objects} selected={['a']} designing={false} hidden={false} armed={null} preview={fieldPreviewOf(bus)} ports={{} as FieldGripPorts} /></div>);
        const move = document.querySelector<HTMLElement>('[data-field-grip="move"]')!;
        bus.frame(view);
        bus.frame(view);
        expect([move.style.left, move.style.top]).toEqual(['400px', '270px']);
        const settled = reads;
        for (let i = 0; i < 5; i++) bus.frame({ ...view, key: `k${i}` });
        expect(reads).toBe(settled);
        // The pill comes out and pushes Look / Walk / Design to another row, over the grip.
        modes = box(300, 250, 200, 40);
        screen.getByTestId('pill').hidden = false;
        await waitFor(() => {
            bus.frame(view);
            const x = parseFloat(move.style.left), y = parseFloat(move.style.top), half = SIZE / 2;
            expect(x + half > 300 && x - half < 500 && y + half > 250 && y - half < 290).toBe(false);
        });
    });

    it('regression: while something is selected the docked site sign stands under its grips', () => {
        expect(baseDeclarations(SIGN_CSS, '.aw-stage:has(.aw-grips[data-selected]) > .aw-sign')).toBe('z-index:2;');
        grips({ x: 50, z: 22, width: 20, depth: 10, resizable: { width: 2, depth: 1 } });
        expect(screen.getByTestId('aw-field-grips').hasAttribute('data-selected')).toBe(true);
    });
});
