/** The stepped wheel: one call per gesture past WHEEL_STEP_PX, a rest of WHEEL_LOCK_MS after it, and no continuous zoom. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { bindGestures, LONG_PRESS_MS, LONG_PRESS_SLOP, STAGE_LONG_PRESS, WHEEL_LOCK_MS, WHEEL_STEP_PX } from './gestures';
import type { RigController } from './rig';

function setup(withStep: boolean) {
    const el = document.createElement('div');
    const rig = { zoomBy: vi.fn(), slideBy: vi.fn(), panBy: vi.fn() } as unknown as RigController;
    const go = vi.fn();
    const off = bindGestures(el, rig, () => 'fill', () => {}, withStep ? () => go : undefined);
    const wheel = (deltaY: number, timeStamp: number) => {
        const e = new WheelEvent('wheel', { deltaY, cancelable: true });
        Object.defineProperty(e, 'timeStamp', { value: timeStamp });
        el.dispatchEvent(e);
        return e;
    };
    return { rig, go, wheel, off };
}

describe('stepped wheel', () => {
    it('adds the travel up and steps once past the threshold, in the wheel direction', () => {
        const { go, rig, wheel, off } = setup(true);
        wheel(-(WHEEL_STEP_PX / 2), 1000);
        expect(go).not.toHaveBeenCalled();
        const e = wheel(-(WHEEL_STEP_PX / 2) - 1, 1010);
        expect(go).toHaveBeenCalledWith(1);
        expect(e.defaultPrevented).toBe(true);
        expect(rig.zoomBy).not.toHaveBeenCalled();
        off();
    });

    it('rests for the lock after a step, then steps again (out for a wheel down)', () => {
        const { go, wheel, off } = setup(true);
        wheel(WHEEL_STEP_PX + 1, 1000);
        wheel(WHEEL_STEP_PX + 1, 1000 + WHEEL_LOCK_MS - 1);
        expect(go).toHaveBeenCalledTimes(1);
        wheel(WHEEL_STEP_PX + 1, 1000 + WHEEL_LOCK_MS);
        expect(go).toHaveBeenCalledTimes(2);
        expect(go).toHaveBeenLastCalledWith(-1);
        off();
    });

    it('zooms continuously when no step handler is given', () => {
        const { rig, wheel, off } = setup(false);
        wheel(-100, 1000);
        expect(rig.zoomBy).toHaveBeenCalledTimes(1);
        off();
    });

    it('regression: the continuous wheel zooms at the rig\'s rate (a camera model\'s, in the world)', () => {
        const el = document.createElement('div');
        const rig = { zoomBy: vi.fn(), slideBy: vi.fn(), panBy: vi.fn(), wheelRate: 0.0012 } as unknown as RigController;
        const off = bindGestures(el, rig, () => 'fill', () => {});
        el.dispatchEvent(new WheelEvent('wheel', { deltaY: -100, cancelable: true }));
        expect(rig.zoomBy).toHaveBeenCalledWith(Math.exp(100 * 0.0012), expect.any(Number), expect.any(Number));
        off();
    });
});

describe('touch long press (the mockup\'s select-and-open-the-action-bar)', () => {
    afterEach(() => { vi.useRealTimers(); });

    const pointer = (type: string, init: { x: number; y: number; pointerType?: string; id?: number }) =>
        new PointerEvent(type, { pointerId: init.id ?? 1, pointerType: init.pointerType ?? 'touch', clientX: init.x, clientY: init.y, bubbles: true, cancelable: true });

    function bound() {
        vi.useFakeTimers();
        const el = document.createElement('div');
        el.setPointerCapture = vi.fn(); // a drag captures its pointer; jsdom tracks no real pointers
        const rig = { zoomBy: vi.fn(), slideBy: vi.fn(), panBy: vi.fn(), groundPanBy: vi.fn(), wheelRate: 0.0015 } as unknown as RigController;
        const seen: unknown[] = [];
        el.addEventListener(STAGE_LONG_PRESS, (e) => seen.push((e as CustomEvent).detail));
        const off = bindGestures(el, rig, () => 'fill', () => {});
        return { el, rig, seen, off };
    }

    it('a finger held still dispatches the long press at its point, and the lift is not a click', () => {
        const { el, seen, off } = bound();
        el.dispatchEvent(pointer('pointerdown', { x: 10, y: 20 }));
        vi.advanceTimersByTime(LONG_PRESS_MS - 1);
        expect(seen).toEqual([]);
        vi.advanceTimersByTime(1);
        expect(seen).toEqual([{ x: 10, y: 20 }]);
        el.dispatchEvent(pointer('pointerup', { x: 10, y: 20 }));
        const click = new MouseEvent('click', { bubbles: true, cancelable: true });
        el.dispatchEvent(click);
        expect(click.defaultPrevented).toBe(true);
        off();
    });

    it('moving past the slop, lifting early, a second finger or a mouse never long-presses', () => {
        const { el, seen, off } = bound();
        el.dispatchEvent(pointer('pointerdown', { x: 0, y: 0 }));
        el.dispatchEvent(pointer('pointermove', { x: LONG_PRESS_SLOP, y: 0 }));
        vi.advanceTimersByTime(LONG_PRESS_MS);
        el.dispatchEvent(pointer('pointerup', { x: LONG_PRESS_SLOP, y: 0 }));
        el.dispatchEvent(pointer('pointerdown', { x: 0, y: 0 }));
        vi.advanceTimersByTime(LONG_PRESS_MS / 2);
        el.dispatchEvent(pointer('pointerup', { x: 0, y: 0 }));
        vi.advanceTimersByTime(LONG_PRESS_MS);
        el.dispatchEvent(pointer('pointerdown', { x: 0, y: 0 }));
        el.dispatchEvent(pointer('pointerdown', { x: 50, y: 0, id: 2 }));
        vi.advanceTimersByTime(LONG_PRESS_MS);
        el.dispatchEvent(pointer('pointerup', { x: 0, y: 0 }));
        el.dispatchEvent(pointer('pointerup', { x: 50, y: 0, id: 2 }));
        el.dispatchEvent(pointer('pointerdown', { x: 0, y: 0, pointerType: 'mouse' }));
        vi.advanceTimersByTime(LONG_PRESS_MS);
        expect(seen).toEqual([]);
        off();
    });

    it('regression: a finger that wanders 6 px leaves the camera still, a mouse that does drags it', () => {
        const { el, rig, off } = bound();
        const press = (pointerType: string) => {
            el.dispatchEvent(pointer('pointerdown', { x: 0, y: 0, pointerType }));
            el.dispatchEvent(pointer('pointermove', { x: 6, y: 0, pointerType }));
            el.dispatchEvent(pointer('pointerup', { x: 6, y: 0, pointerType }));
        };
        press('touch');
        expect(rig.panBy).not.toHaveBeenCalled();
        press('mouse');
        expect(rig.panBy).toHaveBeenCalledWith(6, 0);
        off();
    });

    it('regression: the tap after a pinch is a click (a pinch sends none of its own to swallow)', () => {
        const { el, rig, off } = bound();
        el.dispatchEvent(pointer('pointerdown', { x: 0, y: 0 }));
        el.dispatchEvent(pointer('pointerdown', { x: 50, y: 0, id: 2 }));
        el.dispatchEvent(pointer('pointermove', { x: 100, y: 0, id: 2 }));
        expect(rig.zoomBy).toHaveBeenCalledTimes(1);
        el.dispatchEvent(pointer('pointerup', { x: 100, y: 0, id: 2 }));
        el.dispatchEvent(pointer('pointerup', { x: 0, y: 0 }));
        el.dispatchEvent(pointer('pointerdown', { x: 10, y: 10 }));
        el.dispatchEvent(pointer('pointerup', { x: 10, y: 10 }));
        const click = new MouseEvent('click', { bubbles: true, cancelable: true });
        el.dispatchEvent(click);
        expect(click.defaultPrevented).toBe(false);
        off();
    });

    it('the rig’s pointers are reachable only while the gestures are bound', () => {
        const { rig, off } = bound();
        rig.pointers!.adopt(pointer('pointermove', { x: 5, y: 5 }));
        expect(rig.pointers!.size).toBe(1);
        off();
        expect(rig.pointers).toBeNull();
    });

    it('unbinding cancels a pending press', () => {
        const { el, seen, off } = bound();
        el.dispatchEvent(pointer('pointerdown', { x: 0, y: 0 }));
        off();
        vi.advanceTimersByTime(LONG_PRESS_MS);
        expect(seen).toEqual([]);
    });
});
