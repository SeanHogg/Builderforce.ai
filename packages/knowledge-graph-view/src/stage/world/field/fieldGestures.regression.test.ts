// @vitest-environment jsdom
/** The field's gestures against the stage's own: what each takes, and what it leaves for the camera and the pick. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { bindFieldGestures, type FieldGesturePorts } from './fieldGestures';

let gesture: ReturnType<FieldGesturePorts['gesture']>;
let ports: Record<Exclude<keyof FieldGesturePorts, 'gesture' | 'groundAt'>, ReturnType<typeof vi.fn>>;
let box: HTMLElement, canvas: HTMLElement, unbind: () => void, stageDown: ReturnType<typeof vi.fn>, stageClick: ReturnType<typeof vi.fn>;

const send = (type: string, x: number, y: number, shiftKey = false) => {
    const e = new MouseEvent(type, { clientX: x, clientY: y, shiftKey, bubbles: true, cancelable: true });
    Object.defineProperty(e, 'pointerId', { value: 1 });
    canvas.dispatchEvent(e);
};

beforeEach(() => {
    box = document.createElement('div'); canvas = document.createElement('canvas');
    box.append(canvas);
    document.body.append(box);
    gesture = null;
    ports = { onMark: vi.fn(), onMarkEnd: vi.fn(), onBox: vi.fn(), onBoxEnd: vi.fn(), onTap: vi.fn(), onPlaceMove: vi.fn(), onPlace: vi.fn(), onCancel: vi.fn() };
    unbind = bindFieldGestures(box, canvas, () => ({ ...ports, gesture: () => gesture, groundAt: (x, z) => ({ x, z }) }));
    stageDown = vi.fn(); stageClick = vi.fn();
    box.addEventListener('pointerdown', stageDown);
    box.addEventListener('click', stageClick);
});
afterEach(() => { unbind(); box.remove(); });

describe('the field’s gestures', () => {
    it('leaves a plain press to the camera and the pick', () => {
        send('pointerdown', 10, 10); send('pointerup', 10, 10); send('click', 10, 10);
        expect(stageDown).toHaveBeenCalledTimes(1);
        expect(stageClick).toHaveBeenCalledTimes(1);
    });

    it('regression: a selecting box never turns the camera, and the click that ends it picks nothing', () => {
        gesture = 'box';
        send('pointerdown', 10, 10, true); send('pointermove', 60, 40, true); send('pointerup', 60, 40, true); send('click', 60, 40, true);
        expect(ports.onBoxEnd).toHaveBeenCalledWith({ left: 10, top: 10, right: 60, bottom: 40 }, true);
        expect(stageDown).not.toHaveBeenCalled();
        expect(stageClick).not.toHaveBeenCalled();
        send('pointerdown', 10, 10, true); send('pointerup', 11, 10, true);
        expect(ports.onTap).toHaveBeenCalledWith(11, 10, true);
    });

    it('draws along the ground, and Escape or a second finger calls the mark off', () => {
        gesture = 'draw';
        send('pointerdown', 1, 1); send('pointermove', 5, 5); send('pointerup', 5, 5);
        expect(ports.onMarkEnd).toHaveBeenCalledWith([{ x: 1, z: 1 }, { x: 5, z: 5 }]);
        send('pointerdown', 1, 1); window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); send('pointerup', 9, 9);
        send('pointerdown', 1, 1); send('pointerdown', 50, 50); send('pointerup', 9, 9);
        expect(ports.onCancel).toHaveBeenCalledTimes(2);
        expect(ports.onMarkEnd).toHaveBeenCalledTimes(1);
    });

    it('an object waiting for its spot is put down by a click, while a drag still turns the camera', () => {
        gesture = 'place';
        send('pointermove', 20, 20);
        expect(ports.onPlaceMove).toHaveBeenCalledWith({ x: 20, z: 20 });
        send('pointerdown', 20, 20); send('click', 80, 20);
        expect(stageDown).toHaveBeenCalledTimes(1);
        expect(ports.onPlace).not.toHaveBeenCalled();
        send('pointerdown', 30, 30); send('click', 30, 30);
        expect(ports.onPlace).toHaveBeenCalledWith({ x: 30, z: 30 });
    });
});
