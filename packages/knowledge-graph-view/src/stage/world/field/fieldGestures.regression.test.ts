// @vitest-environment jsdom
/** The field's gestures against the stage's own: what each takes, and what it leaves for the camera and the pick. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { bindGestures, type RigController } from '@builderforce/stage3d/kit';
import { bindFieldGestures, type FieldGesturePorts } from './fieldGestures';

let gesture: ReturnType<FieldGesturePorts['gesture']>;
let rig: RigController | null;
let ports: Record<Exclude<keyof FieldGesturePorts, 'gesture' | 'groundAt' | 'cameraPointers'>, ReturnType<typeof vi.fn>>;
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
    rig = null;
    ports = { onMarkStart: vi.fn(), onMark: vi.fn(), onMarkEnd: vi.fn(), onBox: vi.fn(), onBoxEnd: vi.fn(), onTap: vi.fn(), onPlaceMove: vi.fn(), onPlace: vi.fn(), onCancel: vi.fn() };
    unbind = bindFieldGestures(box, canvas, () => ({ ...ports, gesture: () => gesture, cameraPointers: () => rig?.pointers ?? null, groundAt: (x, z) => ({ x, z }) }));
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

describe('a place for something that may also be drawn', () => {
    it('regression: the pointer shows it, and a press is a mark of its own that never turns the camera', () => {
        gesture = 'area';
        send('pointermove', 20, 20);
        expect(ports.onPlaceMove).toHaveBeenCalledWith({ x: 20, z: 20 });
        send('pointerdown', 20, 20); send('pointermove', 60, 50); send('pointerup', 60, 50); send('click', 60, 50);
        expect(ports.onMarkEnd).toHaveBeenCalledWith([{ x: 20, z: 20 }, { x: 60, z: 50 }]);
        send('pointerdown', 30, 30); send('pointerup', 30, 30); send('click', 30, 30);
        expect(ports.onMarkEnd).toHaveBeenLastCalledWith([{ x: 30, z: 30 }]);
        expect(ports.onPlace).not.toHaveBeenCalled();
        expect(stageDown).not.toHaveBeenCalled();
        expect(stageClick).not.toHaveBeenCalled();
    });
});

describe('with the stage’s own camera gestures on the same box', () => {
    let unbindCamera: () => void;
    const point = (type: string, id: number, x: number, y: number, pointerType = 'touch') =>
        canvas.dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType, clientX: x, clientY: y, bubbles: true, cancelable: true }));

    beforeEach(() => {
        rig = { zoomBy: vi.fn(), panBy: vi.fn(), groundPanBy: vi.fn(), slideBy: vi.fn(), pointers: null } as unknown as RigController;
        unbindCamera = bindGestures(box, rig, () => 'fill', () => {});
    });
    afterEach(() => unbindCamera());

    it.each([['box', 1, 2], ['box', 2, 1], ['draw', 1, 2], ['draw', 2, 1]] as const)(
        'regression: two fingers spread during `%s` zoom, and lifting finger %i first leaves no stuck pointer', (kind, first, second) => {
            gesture = kind;
            point('pointerdown', 1, 90, 100); point('pointermove', 1, 110, 100);
            expect(rig!.pointers!.size).toBe(0);
            point('pointerdown', 2, 210, 100);
            expect(ports.onCancel).toHaveBeenCalledTimes(1);
            expect(rig!.pointers!.size).toBe(2);
            // The fingers were 100 px apart where the first one IS, not where it was pressed.
            point('pointermove', 2, 310, 100);
            expect(rig!.zoomBy).toHaveBeenCalledWith(2, 210, 100);
            expect(rig!.panBy).not.toHaveBeenCalled();

            point('pointerup', first, 110, 100);
            expect(rig!.pointers!.size).toBe(1);
            // The lifted finger comes back: a pinch again, not a new box or stroke beside the finger the camera has.
            point('pointerdown', first, 150, 100);
            expect(rig!.pointers!.size).toBe(2);
            point('pointerup', first, 150, 100); point('pointerup', second, 310, 100);
            expect(rig!.pointers!.size).toBe(0);
            for (const written of [ports.onBoxEnd, ports.onMarkEnd, ports.onTap]) expect(written).not.toHaveBeenCalled();

            // One finger is the field's again.
            point('pointerdown', 1, 10, 10); point('pointermove', 1, 60, 60); point('pointerup', 1, 60, 60);
            expect(kind === 'box' ? ports.onBoxEnd : ports.onMarkEnd).toHaveBeenCalledTimes(1);
            expect(rig!.zoomBy).toHaveBeenCalledTimes(1);
        });

    it('regression: a finger that wanders 6 px taps, so the selection is not replaced; a mouse that does pulls a box', () => {
        gesture = 'box';
        const press = (type: string) => { point('pointerdown', 1, 10, 10, type); point('pointermove', 1, 16, 10, type); point('pointerup', 1, 16, 10, type); };
        press('touch');
        expect(ports.onTap).toHaveBeenCalledWith(16, 10, false);
        expect(ports.onBox).not.toHaveBeenCalled();
        expect(ports.onBoxEnd).not.toHaveBeenCalled();
        press('mouse');
        expect(ports.onTap).toHaveBeenCalledTimes(1);
        expect(ports.onBoxEnd).toHaveBeenCalledWith({ left: 10, top: 10, right: 16, bottom: 10 }, false);
    });

    it('regression: a finger that wanders 6 px puts the waiting object down and leaves the camera still; a mouse that does turns it', () => {
        gesture = 'place';
        const press = (type: string) => {
            point('pointerdown', 1, 30, 30, type); point('pointermove', 1, 36, 30, type); point('pointerup', 1, 36, 30, type);
            // Some browsers send the click as a plain MouseEvent, without the pointer's type.
            send('click', 36, 30);
        };
        press('touch');
        expect(ports.onPlace).toHaveBeenCalledWith({ x: 36, z: 30 });
        expect(rig!.panBy).not.toHaveBeenCalled();
        press('mouse');
        expect(ports.onPlace).toHaveBeenCalledTimes(1);
        expect(rig!.panBy).toHaveBeenCalledWith(6, 0);
    });
});
