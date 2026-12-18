// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { ListFallback } from '../ListFallback';
import { DEFAULT_KNOWLEDGE_GRAPH_LABELS as L, fillTemplate } from '../labels';
import { LENSES } from '../lenses';
import { A, DOC, FACT, MISSING, UTIL, WITHHELD, cyclicFixture } from './explorerFixture';
import type { KNode } from '@seanhogg/builderforce-memory/knowledge';
import { LIST_PAGE, shortRevision } from './nodeQuery';

const graph = cyclicFixture();

function mount(selected: string | null = null) {
    const onSelect = vi.fn(), onShow = vi.fn();
    const view = render(<ListFallback graph={graph} nodes={graph.nodes} lens={LENSES.structure} labels={L} selected={selected} onSelect={onSelect} onShow={onShow} />);
    const rows = () => [...view.container.querySelectorAll<HTMLElement>('[data-node-row]')];
    const rowRefs = () => rows().map((r) => r.getAttribute('data-node-row'));
    const rowOf = (ref: string) => rows().find((r) => r.getAttribute('data-node-row') === ref)!;
    const showInGraph = () => fireEvent.click(screen.getByRole('button', { name: L.explorerShowInGraph }));
    return { ...view, onSelect, onShow, rows, rowRefs, rowOf, showInGraph };
}

describe('ListFallback search and filters (MEM-14)', () => {
    it('lists every node of the cyclic, shared-dependency projection once', () => {
        const { rowRefs } = mount();
        expect(rowRefs()).toHaveLength(7);
        expect(new Set(rowRefs()).size).toBe(7);
    });

    it('shows the same refs in the list as it highlights in the graph, for a search', () => {
        const { rowRefs, onShow, showInGraph } = mount();
        fireEvent.change(screen.getByRole('searchbox', { name: L.explorerSearchLabel }), { target: { value: 'util' } });
        expect(rowRefs().sort()).toEqual([FACT, UTIL].sort());
        showInGraph();
        expect(onShow).toHaveBeenCalledTimes(1);
        expect([...onShow.mock.calls[0]![0] as string[]].sort()).toEqual(rowRefs().sort());
        expect(screen.getByText(fillTemplate(L.explorerMatches, { shown: 2, total: 7 }))).toBeTruthy();
    });

    it('filters by kind, origin and revision with the same result in both', () => {
        const { rowRefs, onShow, showInGraph } = mount();
        fireEvent.change(screen.getByRole('combobox', { name: L.nodeKind }), { target: { value: 'fact' } });
        expect(rowRefs()).toEqual([FACT]);
        fireEvent.change(screen.getByRole('combobox', { name: L.nodeKind }), { target: { value: '' } });
        fireEvent.change(screen.getByRole('combobox', { name: L.explorerRevisionLabel }), { target: { value: 'stale' } });
        expect(rowRefs()).toEqual([DOC]);
        showInGraph();
        expect(onShow).toHaveBeenLastCalledWith([DOC]);
        fireEvent.change(screen.getByRole('combobox', { name: L.explorerRevisionLabel }), { target: { value: 'all' } });
        fireEvent.change(screen.getByRole('combobox', { name: L.nodeOrigin }), { target: { value: 'human' } });
        expect(rowRefs()).toEqual([FACT]);
        fireEvent.click(screen.getByRole('button', { name: L.explorerClear }));
        expect(rowRefs()).toHaveLength(7);
    });

    it('regression: lays out one page of rows and offers the rest as "Show N more"', () => {
        const nodes: KNode[] = Array.from({ length: LIST_PAGE + 50 }, (_, i) => ({
            ref: `src:big::n${String(i).padStart(4, '0')}.ts`, kind: 'file', label: `n${String(i).padStart(4, '0')}.ts`, pack: 'code', importance: 1 - i / 1000, origin: 'extracted',
        }) as KNode);
        const big = { ...graph, nodes, edges: [] };
        const { container } = render(<ListFallback graph={big} nodes={nodes} lens={LENSES.structure} labels={L} selected={null} onSelect={vi.fn()} onShow={vi.fn()} />);
        const count = () => container.querySelectorAll('[data-node-row]').length;
        expect(count()).toBe(LIST_PAGE);
        fireEvent.click(screen.getByRole('button', { name: fillTemplate(L.explorerShowMore, { count: 50 }) }));
        expect(count()).toBe(LIST_PAGE + 50);
        expect(screen.queryByRole('button', { name: fillTemplate(L.explorerShowMore, { count: 50 }) })).toBeNull();
    });

    it('says so when nothing matches, and still renders', () => {
        const { rowRefs } = mount();
        fireEvent.change(screen.getByRole('searchbox', { name: L.explorerSearchLabel }), { target: { value: 'zzz' } });
        expect(rowRefs()).toEqual([]);
        expect(screen.getByText(L.explorerNoMatches)).toBeTruthy();
    });
});

describe('ListFallback keyboard (MEM-14)', () => {
    it('is ONE tab stop, and the arrows reach every node', () => {
        const { rows } = mount();
        expect(rows().filter((r) => r.tabIndex === 0)).toHaveLength(1);
        const first = rows()[0]!;
        act(() => first.focus());
        const reached = new Set<string>([first.getAttribute('data-node-row')!]);
        for (let i = 0; i < rows().length; i += 1) {
            fireEvent.keyDown(document.activeElement!, { key: 'ArrowDown' });
            reached.add((document.activeElement as HTMLElement).getAttribute('data-node-row')!);
        }
        expect(reached.size).toBe(7);
        expect(document.activeElement).toBe(rows()[rows().length - 1]);
        expect(rows().filter((r) => r.tabIndex === 0)).toEqual([document.activeElement]);
        fireEvent.keyDown(document.activeElement!, { key: 'Home' });
        expect(document.activeElement).toBe(rows()[0]);
    });

    it('opens the inspector with Enter', () => {
        const { rowOf, onSelect } = mount();
        act(() => rowOf(A).focus());
        fireEvent.keyDown(rowOf(A), { key: 'Enter' });
        expect(onSelect).toHaveBeenCalledWith(A);
    });

    it('shows the source path and revision the inspector shows, on each row', () => {
        const { rowOf } = mount();
        const meta = rowOf(UTIL).querySelector('[data-node-meta]')!.textContent!;
        const util = graph.nodes.find((n) => n.ref === UTIL)!;
        expect(meta).toContain(L.explorerRevisionLabel);
        expect(meta).toContain(shortRevision(util.sourceHash!));
        expect(rowOf(FACT).querySelector('[data-node-meta]')!.textContent).toContain(L.explorerRevisionNone);
    });
});

describe('ListFallback unavailable nodes (MEM-14)', () => {
    it('regression: does not inspect a missing node: Enter and a click show the placeholder instead', () => {
        const { rowOf, onSelect, container } = mount();
        expect(rowOf(MISSING).getAttribute('aria-disabled')).toBe('true');
        fireEvent.keyDown(rowOf(MISSING), { key: 'Enter' });
        fireEvent.click(rowOf(MISSING));
        expect(onSelect).not.toHaveBeenCalled();
        expect(container.querySelector('[data-node-unavailable="missing"]')?.textContent).toBe(L.explorerUnavailableMissing);
    });

    it('never lists a withheld node, counts it, and renders a withheld selection as a placeholder', () => {
        const { rowRefs, container } = mount(WITHHELD);
        expect(rowRefs()).not.toContain(WITHHELD);
        expect(screen.getByText(fillTemplate(L.explorerWithheld, { count: 1 }))).toBeTruthy();
        const placeholder = container.querySelector('[data-node-unavailable="restricted"]')!;
        expect(placeholder.textContent).toBe(L.explorerUnavailableRestricted);
        expect(placeholder.textContent).not.toContain('secret');
    });

    it('renders a selection the projection does not hold at all without throwing', () => {
        expect(() => mount('src:cyc::nowhere.ts')).not.toThrow();
        expect(document.querySelector('[data-node-unavailable="missing"]')).toBeTruthy();
    });
});
