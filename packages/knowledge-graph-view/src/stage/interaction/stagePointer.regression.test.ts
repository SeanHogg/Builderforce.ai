// @vitest-environment jsdom
/** The pointer on the canvas: the hover cursor (M:4553), a click on empty ground letting go (M:4556), and what is not a click. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { STAGE_LONG_PRESS } from '@builderforce/stage3d/kit';
import type { Target } from './affordances';
import { bindStagePointer } from './stagePointer';
import { target } from './targetFixture';

const kiosk = target('kiosk', { key: 'canvas:app', source: 'place' });

function setup() {
    const box = document.createElement('div'), canvas = document.createElement('canvas'), badge = document.createElement('button');
    box.append(canvas, badge);
    const on = {
        under: null as Target | null, stage: null as 'mark' | 'link' | null, walk: false,
        onPoint: vi.fn(), onHover: vi.fn(), onPick: vi.fn(), onLetGo: vi.fn(),
    };
    const ports = { ...on, objectAt: () => on.under, stageHit: () => on.stage, pressAt: () => on.under, walking: () => on.walk };
    const unbind = bindStagePointer(box, canvas, () => ports);
    const send = (type: string, x = 0, y = 0, el: HTMLElement = canvas) => el.dispatchEvent(new MouseEvent(type, { clientX: x, clientY: y, bubbles: true }));
    const click = (el?: HTMLElement) => { send('pointerdown', 10, 10, el); send('pointerup', 10, 10, el); send('click', 10, 10, el); };
    return { box, canvas, badge, on, unbind, send, click };
}

let s: ReturnType<typeof setup>;
beforeEach(() => { s = setup(); });

describe('a click on the stage', () => {
    it('regression: on empty ground it lets the pick go; on an object it picks it', () => {
        s.click();
        expect(s.on.onLetGo).toHaveBeenCalledTimes(1);
        s.on.under = kiosk;
        s.click();
        expect(s.on.onPick).toHaveBeenCalledWith(kiosk);
        expect(s.on.onLetGo).toHaveBeenCalledTimes(1);
    });

    it('regression: a drag or an orbit lets nothing go, even one that ends where it began', () => {
        s.send('pointerdown', 10, 10); s.send('pointermove', 60, 10); s.send('click', 60, 10);
        s.send('pointerdown', 10, 10); s.send('pointermove', 60, 10); s.send('pointermove', 10, 10); s.send('click', 10, 10);
        expect(s.on.onLetGo).not.toHaveBeenCalled();
    });

    it('regression: a finger that wanders 6 px still picks, a mouse that does has dragged', () => {
        s.on.under = kiosk;
        const press = (pointerType: string) => {
            for (const [type, x] of [['pointerdown', 10], ['pointermove', 16], ['pointerup', 16]] as const) {
                s.canvas.dispatchEvent(new PointerEvent(type, { pointerType, clientX: x, clientY: 10, bubbles: true }));
            }
            s.send('click', 16, 10);
        };
        press('mouse');
        expect(s.on.onPick).not.toHaveBeenCalled();
        press('touch');
        expect(s.on.onPick).toHaveBeenCalledWith(kiosk);
    });

    it('regression: a click on a mark, a link or a badge, or while walking, lets nothing go', () => {
        s.on.stage = 'mark'; s.click();
        s.on.stage = 'link'; s.click();
        s.on.stage = null; s.click(s.badge);
        s.on.walk = true; s.click();
        expect(s.on.onLetGo).not.toHaveBeenCalled();
        expect(s.on.onPick).not.toHaveBeenCalled();
    });

    it('regression: the finger lifting after a long press does not let go of what the press picked', () => {
        s.on.under = kiosk;
        s.send('pointerdown', 10, 10);
        s.box.dispatchEvent(new CustomEvent(STAGE_LONG_PRESS, { detail: { x: 10, y: 10 } }));
        expect(s.on.onPick).toHaveBeenCalledTimes(1);
        s.on.under = null;
        s.send('click', 10, 10);
        expect(s.on.onLetGo).not.toHaveBeenCalled();
    });
});

describe('the hover cursor', () => {
    it('regression: a hovered place shows the pointer cursor, restored off it, on leave and on unbind', () => {
        s.on.under = kiosk;
        s.send('pointermove', 5, 5);
        expect(s.canvas.style.cursor).toBe('pointer');
        expect(s.on.onHover).toHaveBeenLastCalledWith(kiosk.key);
        s.on.under = null;
        s.send('pointermove', 6, 5);
        expect(s.canvas.style.cursor).toBe('');
        s.on.under = kiosk;
        s.send('pointermove', 5, 5);
        s.box.dispatchEvent(new MouseEvent('pointerleave'));
        expect(s.canvas.style.cursor).toBe('');
        expect(s.on.onHover).toHaveBeenLastCalledWith(null);
        s.send('pointermove', 5, 5);
        s.unbind();
        expect(s.canvas.style.cursor).toBe('');
        s.send('pointermove', 5, 5);
        expect(s.canvas.style.cursor).toBe('');
    });
});
