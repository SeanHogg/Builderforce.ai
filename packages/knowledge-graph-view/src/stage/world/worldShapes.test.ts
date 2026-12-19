// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import { BoxGeometry, PlaneGeometry } from 'three';
import { boxShape, shapeGeometry, UNIT_BOX, useShapeGeometry, type Shape } from './worldShapes';

describe('the world\'s shapes', () => {
    it('makes the unit box a 1 × 1 × 1 box centred on its origin, so a mesh scales it to its size', () => {
        const box = shapeGeometry(UNIT_BOX) as BoxGeometry;
        box.computeBoundingBox();
        expect(box.boundingBox!.min.toArray()).toEqual([-0.5, -0.5, -0.5]);
        expect(box.boundingBox!.max.toArray()).toEqual([0.5, 0.5, 0.5]);
        expect(box.parameters).toMatchObject({ width: 1, height: 1, depth: 1 });
        box.dispose();
    });

    it('hands every caller its own geometry (each owner disposes its own)', () => {
        const a = shapeGeometry(UNIT_BOX), b = shapeGeometry(UNIT_BOX);
        expect(a).not.toBe(b);
        a.dispose();
        b.dispose();
    });

    it('builds a box from its [width, height, depth] triple', () => {
        expect(boxShape([1.6, 3.6, 1.3])).toEqual(['box', 1.6, 3.6, 1.3]);
        const box = shapeGeometry(boxShape([2, 3, 4])) as BoxGeometry;
        expect(box).toBeInstanceOf(BoxGeometry);
        expect(box.parameters).toMatchObject({ width: 2, height: 3, depth: 4 });
        box.dispose();
    });

    it('builds a flat plane of the given width and height (a card, a kiosk screen, the diorama sheet)', () => {
        const plane = shapeGeometry(['plane', 3.6, 2.4]) as PlaneGeometry;
        expect(plane).toBeInstanceOf(PlaneGeometry);
        expect(plane.parameters).toMatchObject({ width: 3.6, height: 2.4 });
        plane.dispose();
    });

    it('keeps one geometry per shape value across renders and disposes it on a new shape and on unmount', () => {
        const { result, rerender, unmount } = renderHook(({ shape }: { shape: Shape }) => useShapeGeometry(shape),
            { initialProps: { shape: ['plane', 1, 2] as Shape } });
        const first = result.current;
        const disposeFirst = vi.spyOn(first, 'dispose');
        rerender({ shape: ['plane', 1, 2] });
        expect(result.current).toBe(first);
        expect(disposeFirst).not.toHaveBeenCalled();
        rerender({ shape: ['plane', 2, 2] });
        expect(result.current).not.toBe(first);
        expect(disposeFirst).toHaveBeenCalledTimes(1);
        const second = result.current;
        const disposeSecond = vi.spyOn(second, 'dispose');
        unmount();
        expect(disposeSecond).toHaveBeenCalledTimes(1);
    });
});
