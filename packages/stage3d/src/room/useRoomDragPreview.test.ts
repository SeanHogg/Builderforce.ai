// @vitest-environment jsdom
/**
 * The ONE furniture drag preview (shared by the canvas Room designer and the Agent World's HQ room): a drag draws a preview,
 * the put-down hands it to the writer once, and a drag left mid-way never leaks into the next one.
 */
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { addRoomFurniture, defaultCanvasRoomDesign, moveRoomFurniture } from '@builderforce/creation-canvas-contract';
import { useRoomDragPreview } from './useRoomDragPreview';

const { design, furniture } = addRoomFurniture(defaultCanvasRoomDesign(), { kind: 'desk' });

describe('useRoomDragPreview', () => {
    it('draws each drag step and commits the last one once, on put-down', () => {
        const commit = vi.fn();
        const { result } = renderHook(() => useRoomDragPreview(design));
        act(() => { result.current.begin(); result.current.show(moveRoomFurniture(result.current.current(), furniture.id, 1, 1)); });
        const moved = moveRoomFurniture(result.current.current(), furniture.id, 2, 1);
        act(() => { result.current.show(moved); });
        expect(result.current.shown).toBe(moved);
        expect(result.current.latest()).toBe(design);
        act(() => { result.current.end(commit); });
        expect(commit).toHaveBeenCalledTimes(1);
        expect(commit).toHaveBeenCalledWith(moved);
        expect(result.current.shown).toBe(design);
    });

    it('commits nothing when no drag is in flight', () => {
        const commit = vi.fn();
        const { result } = renderHook(() => useRoomDragPreview(design));
        act(() => { result.current.end(commit); });
        expect(commit).not.toHaveBeenCalled();
    });

    it('begin drops a drag left mid-way, so the next drag starts from the design', () => {
        const { result } = renderHook(() => useRoomDragPreview(design));
        act(() => { result.current.show(moveRoomFurniture(design, furniture.id, 2, 1)); });
        act(() => { result.current.begin(); });
        expect(result.current.current()).toBe(design);
        expect(result.current.shown).toBe(design);
    });

    it('while disabled the preview is not shown, and disabling drops the drag in flight', () => {
        const { result, rerender } = renderHook(({ enabled }) => useRoomDragPreview(design, enabled), { initialProps: { enabled: true } });
        act(() => { result.current.show(moveRoomFurniture(design, furniture.id, 2, 1)); });
        rerender({ enabled: false });
        expect(result.current.shown).toBe(design);
        rerender({ enabled: true });
        expect(result.current.current()).toBe(design);
        expect(result.current.shown).toBe(design);
    });
});

describe('useRoomDragPreview cancel', () => {
    it('regression: a cancelled drag drops the preview and commits nothing, even on a later put-down', () => {
        const commit = vi.fn();
        const { result } = renderHook(() => useRoomDragPreview(design));
        act(() => { result.current.begin(); result.current.show(moveRoomFurniture(result.current.current(), furniture.id, 2, 1)); });
        act(() => { result.current.cancel(); });
        expect(result.current.shown).toBe(design);
        act(() => { result.current.end(commit); });
        expect(commit).not.toHaveBeenCalled();
    });
});
