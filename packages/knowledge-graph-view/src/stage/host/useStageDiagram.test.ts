// @vitest-environment jsdom
/** The stage host's diagram state, extracted from StageHost (a split, not a change): pick, notation, node pick and Esc. */
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { PlacementCamera } from '../types';
import type { DiagramScene } from './diagramPlacement';
import { useStageDiagram } from './useStageDiagram';
import { useStageEscape } from './useStageEscape';

const scene = (id: string) => ({ id, model: { nodes: [{ id: 'n1', ref: 'src/a.ts' }], edges: [] } }) as unknown as DiagramScene;

describe('useStageDiagram', () => {
    it('regression: the Sequence camera shows its sequence diagram, other cameras none until one is picked', () => {
        const { result, rerender } = renderHook(({ camera }) => useStageDiagram('root', camera, undefined), { initialProps: { camera: 'sequence' as PlacementCamera } });
        expect(result.current.active).toBe('sequenceDiagram');
        // A sequence diagram is only visible once its scene is built.
        expect(result.current.visible).toBeNull();
        rerender({ camera: 'graph' });
        expect(result.current.active).toBeNull();
        act(() => result.current.show('c4Context'));
        expect(result.current.active).toBe('c4Context');
        expect(result.current.visible).toBe('c4Context');
    });

    it('regression: a pick belongs to its root and camera', () => {
        const { result, rerender } = renderHook(({ root, camera }) => useStageDiagram(root, camera, undefined), { initialProps: { root: 'r1', camera: 'graph' as PlacementCamera } });
        act(() => result.current.show('c4Context'));
        rerender({ root: 'r2', camera: 'graph' });
        expect(result.current.active).toBeNull();
        rerender({ root: 'r1', camera: 'flow' });
        expect(result.current.active).toBeNull();
    });

    it('regression: picking a C4 node opens Selected and activates its ref; Esc drops the node, then closes the diagram', () => {
        const choose = vi.fn();
        const { result } = renderHook(() => useStageDiagram('root', 'graph', choose));
        const activate = vi.fn();
        act(() => { result.current.show('c4Context'); result.current.setScene(scene('c4Context')); });
        result.current.activate.current = activate;
        act(() => result.current.pickNotation('diagram:n1'));
        expect(result.current.selection).toBe('diagram:n1');
        expect(result.current.node?.id).toBe('n1');
        expect(choose).toHaveBeenCalledWith('selected');
        expect(activate).toHaveBeenCalledWith('src/a.ts');
        act(() => result.current.escape());
        expect(result.current.selection).toBeNull();
        expect(result.current.active).toBe('c4Context');
        act(() => result.current.escape());
        expect(result.current.active).toBeNull();
    });
});

describe('useStageEscape', () => {
    it('regression: Esc over the shown box runs the handler, not while typing in a field', () => {
        const box = document.createElement('div');
        const input = document.createElement('input');
        box.append(input);
        document.body.append(box);
        const onEscape = vi.fn();
        renderHook(() => useStageEscape({ current: box }, onEscape));
        input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        expect(onEscape).not.toHaveBeenCalled();
        box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        expect(onEscape).toHaveBeenCalledTimes(1);
        box.remove();
    });
});
