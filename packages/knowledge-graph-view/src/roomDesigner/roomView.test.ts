// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { roomPieceWorldTransform, type CanvasRoomDesign, type RoomFurniture } from '@builderforce/creation-canvas-contract';
import { WHOLE_BUILDING, designInView, frameOfView, groundInView, levelsInView, roomTrail, useRoomView } from './roomView';

const piece = (id: string, extra: Partial<RoomFurniture> = {}): RoomFurniture => ({ id, kind: 'desk', position: [0, 0, 0], yaw: 0, scale: [1, 1, 1], ...extra });
const design: CanvasRoomDesign = {
    schemaVersion: 3, layout: 'custom', floor: { width: 12, depth: 10 }, wall: { height: 3 },
    levels: [
        { id: 'cellar', name: 'Cellar', elevation: -3, height: 3 }, { id: 'first', name: 'First', elevation: 3, height: 3 }, { id: 'attic', name: 'Attic', elevation: 6, height: 3 },
    ],
    furniture: [
        piece('rack', { kind: 'shelf', levelId: 'cellar' }), piece('sofa', { kind: 'sofa' }), piece('desk', { levelId: 'first', position: [4, 0, 2] }),
        piece('lamp', { kind: 'lamp', parentId: 'desk', position: [0.2, 0.74, 0] }), piece('bulb', { kind: 'lamp', parentId: 'lamp', position: [0, 1, 0] }), piece('bed', { levelId: 'attic' }),
    ],
};
const ids = (shown: CanvasRoomDesign) => shown.furniture.map(({ id }) => id);

describe('what is on show', () => {
    it('is the design itself while the whole building is', () => {
        expect(designInView(design)).toBe(design);
        expect(designInView(design, WHOLE_BUILDING)).toBe(design);
        expect(levelsInView(design, WHOLE_BUILDING)).toHaveLength(3);
    });

    it('is the chosen level with those under it, and nothing above', () => {
        const view = { level: 'first', inside: null };
        expect(ids(designInView(design, view))).toEqual(['rack', 'sofa', 'desk', 'lamp', 'bulb']);
        expect(levelsInView(design, view).map(({ id }) => id)).toEqual(['cellar', 'first']);
        expect(groundInView(design, view)).toBe(true);
        expect(ids(designInView(design, { level: null, inside: null }))).toEqual(['rack', 'sofa']);
    });

    it('leaves the ground storey out from a basement', () => {
        const view = { level: 'cellar', inside: null };
        expect(ids(designInView(design, view))).toEqual(['rack']);
        expect(groundInView(design, view)).toBe(false);
    });

    it('inside a piece is its own contents, standing exactly where they stand in the building', () => {
        const shown = designInView(design, { level: undefined, inside: 'desk' });
        expect(ids(shown)).toEqual(['desk', 'lamp', 'bulb']);
        const lamp = shown.furniture.find(({ id }) => id === 'lamp')!;
        expect(lamp.position).toEqual(roomPieceWorldTransform(design, 'lamp')!.position);
        expect(lamp.parentId).toBeUndefined();
        expect(levelsInView(design, { level: undefined, inside: 'desk' })).toEqual([]);
    });

    it('hides the piece a person is in when what it holds is within its body', () => {
        const cabinet = { ...design, furniture: [piece('cabinet', { kind: 'shelf' }), piece('router', { kind: 'lamp', parentId: 'cabinet', position: [0, 0.5, 0] })] };
        expect(ids(designInView(cabinet, { level: undefined, inside: 'cabinet' }))).toEqual(['router']);
    });

    it('frames the floor, or the contents at their own height', () => {
        expect(frameOfView(design, { level: 'first', inside: null })).toEqual({ x: 0, z: 0, y: 3, width: 12, depth: 10 });
        const inside = frameOfView(design, { level: undefined, inside: 'desk' });
        expect(inside.x).toBeCloseTo(4, 0);
        expect(inside.y).toBeCloseTo(3);
        expect(inside.width).toBeLessThan(4);
    });
});

it('the trail runs from the outermost piece to the one a person is in', () => {
    expect(roomTrail(design, 'bulb').map(({ id }) => id)).toEqual(['desk', 'lamp', 'bulb']);
    expect(roomTrail(design, null)).toEqual([]);
});

it('a view lets go of a level or piece the design no longer has, and a level steps out of a piece', () => {
    const { result, rerender } = renderHook(({ room }) => useRoomView(room), { initialProps: { room: design } });
    act(() => result.current.showLevel('first'));
    act(() => result.current.enter('desk'));
    expect([result.current.level, result.current.inside]).toEqual(['first', 'desk']);
    act(() => result.current.showLevel('attic'));
    expect(result.current.inside).toBeNull();
    act(() => result.current.enter('sofa'));
    rerender({ room: { ...design, levels: [], furniture: [] } });
    expect([result.current.level, result.current.inside]).toEqual([undefined, null]);
});
