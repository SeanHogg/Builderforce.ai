// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { dragPointer } from './pointerDrag';

afterEach(() => { document.body.replaceChildren(); vi.restoreAllMocks(); });

const fire = (target: EventTarget, type: string) => target.dispatchEvent(new MouseEvent(type, { bubbles: true }));
const escape = () => {
    const event = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true, bubbles: true });
    window.dispatchEvent(event);
    return event;
};
function open() {
    const grip = document.body.appendChild(document.createElement('button'));
    const drag = { move: vi.fn(), up: vi.fn(), cancel: vi.fn() };
    dragPointer(grip, 1, drag);
    return { grip, drag };
}

it('regression: a grip taken off the page mid-drag ends its drag, and leaves no listener on the window', () => {
    const added = vi.spyOn(window, 'addEventListener'), removed = vi.spyOn(window, 'removeEventListener');
    const { grip, drag } = open();
    grip.remove();
    fire(window, 'pointermove');
    fire(window, 'pointerup');
    expect(drag.cancel).toHaveBeenCalledTimes(1);
    expect(drag.up).not.toHaveBeenCalled();
    const named = (spy: { mock: { calls: unknown[][] } }) => spy.mock.calls.map(([type]) => String(type)).sort();
    expect(named(removed)).toEqual(named(added));
    expect(escape().defaultPrevented).toBe(false);
});

it('regression: Escape after the grip is gone is left to whoever is next', () => {
    const { grip, drag } = open();
    grip.remove();
    expect(escape().defaultPrevented).toBe(false);
    expect(drag.cancel).toHaveBeenCalledTimes(1);
});

it('a drag whose grip stands moves, is put down once, and is called off by Escape', () => {
    const first = open();
    fire(first.grip, 'pointermove');
    fire(first.grip, 'pointerup');
    fire(first.grip, 'pointermove');
    expect([first.drag.move, first.drag.up, first.drag.cancel].map((spy) => spy.mock.calls.length)).toEqual([1, 1, 0]);
    const second = open();
    expect(escape().defaultPrevented).toBe(true);
    expect(second.drag.cancel).toHaveBeenCalledTimes(1);
});
