// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import type { KNode } from '@seanhogg/builderforce-memory/knowledge';
import { useNodeExplorer } from './useNodeExplorer';
import { A, MISSING, WITHHELD, cyclicFixture } from './explorerFixture';

const graph = cyclicFixture();

/** A projection far larger than one page: the layout must only ever see a page of it. */
function wide(count: number): KNode[] {
    return Array.from({ length: count }, (_, i) => ({
        ref: `src:wide::n${i}.ts`, kind: 'file', label: `n${i}.ts`, pack: 'code', importance: 1 - i / (count * 2), origin: 'extracted',
    }) as KNode);
}

describe('useNodeExplorer', () => {
    it('lays out only the visible bounded subset, never every match', () => {
        const layout = vi.fn((visible: readonly KNode[]) => visible.length);
        const nodes = wide(1000);
        const { result } = renderHook(() => useNodeExplorer({ graph: { nodes, edges: [] }, nodes, selected: null, onSelect: vi.fn(), page: 50, layout }));
        expect(result.current.explored.matches).toHaveLength(1000);
        for (const [visible] of layout.mock.calls) expect(visible.length).toBeLessThanOrEqual(50);
        expect(result.current.explored.hidden).toBe(950);

        act(() => result.current.showMore());
        for (const [visible] of layout.mock.calls) expect(visible.length).toBeLessThanOrEqual(100);
        expect(result.current.groups).toBe(100);
    });

    it('resets the page when the query changes', () => {
        const nodes = wide(300);
        const { result } = renderHook(() => useNodeExplorer({ graph: { nodes, edges: [] }, nodes, selected: null, onSelect: vi.fn(), page: 100 }));
        act(() => result.current.showMore());
        expect(result.current.explored.visible).toHaveLength(200);
        act(() => result.current.setQuery({ text: 'n1' }));
        expect(result.current.explored.visible.length).toBeLessThanOrEqual(100);
        act(() => result.current.clear());
        expect(result.current.query.text).toBe('');
    });

    it('opens the inspector for a projected node only', () => {
        const onSelect = vi.fn();
        const { result } = renderHook(() => useNodeExplorer({ graph, nodes: graph.nodes, selected: null, onSelect }));
        act(() => result.current.inspect(MISSING));
        expect(onSelect).not.toHaveBeenCalled();
        expect(result.current.unavailable).toBe('missing');
        act(() => result.current.inspect(WITHHELD));
        expect(onSelect).not.toHaveBeenCalled();
        expect(result.current.unavailable).toBe('restricted');
        act(() => result.current.inspect(A));
        expect(onSelect).toHaveBeenCalledWith(A);
        expect(result.current.unavailable).toBeNull();
        expect(result.current.withheld).toBe(1);
    });

    it('names an unavailable selection without throwing', () => {
        const { result } = renderHook(() => useNodeExplorer({ graph, nodes: graph.nodes, selected: WITHHELD, onSelect: vi.fn() }));
        expect(result.current.unavailable).toBe('restricted');
        expect(result.current.explored.visible.map((n) => n.ref)).not.toContain(WITHHELD);
    });

    it('regression: a refusal is dropped once another node is selected (e.g. from the graph)', () => {
        const { result, rerender } = renderHook(({ selected }: { selected: string | null }) => useNodeExplorer({ graph, nodes: graph.nodes, selected, onSelect: vi.fn() }), { initialProps: { selected: null as string | null } });
        act(() => result.current.inspect(MISSING));
        expect(result.current.unavailable).toBe('missing');
        rerender({ selected: A });
        expect(result.current.unavailable).toBeNull();
    });
});
