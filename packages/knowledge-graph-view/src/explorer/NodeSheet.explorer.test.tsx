// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { NodeSheet } from '../NodeSheet';
import { nodeIndex } from '../graphModel';
import { DEFAULT_KNOWLEDGE_GRAPH_LABELS as L } from '../labels';
import { fixtureSource } from '../testing';
import { A, DOC, FACT, MISSING, WITHHELD, cyclicFixture } from './explorerFixture';
import { shortRevision } from './nodeQuery';

const graph = cyclicFixture();
const index = nodeIndex(graph);

function mount(selected: string | null, onOpenSource = vi.fn()) {
    render(
        <NodeSheet
            graph={graph} index={index} selected={selected} tracing={false} labels={L} source={fixtureSource([graph])} compact={false}
            onClose={vi.fn()} onTrace={vi.fn()} onSelect={vi.fn()} onChanged={vi.fn()} onOpenSource={onOpenSource}
        />,
    );
    return { onOpenSource };
}

describe('the selected-node inspector (MEM-14)', () => {
    it('shows the source link and revision of a node in the cyclic projection', () => {
        const { onOpenSource } = mount(A);
        const panel = screen.getByRole('dialog');
        const source = within(panel).getByTestId('kg-node-source');
        fireEvent.click(within(source).getByRole('button', { name: `${L.explorerOpenSource}: app/a.ts` }));
        expect(onOpenSource).toHaveBeenCalledWith({ path: 'app/a.ts', startLine: 12, endLine: 12 });
        const a = graph.nodes.find((n) => n.ref === A)!;
        expect(within(panel).getByTestId('kg-node-revision').textContent).toContain(shortRevision(a.sourceHash!));
    });

    it('marks a stale revision', () => {
        mount(DOC);
        expect(screen.getByTestId('kg-node-revision').textContent).toContain(L.legend.stale!);
    });

    it('names no source and no revision for a stored fact', () => {
        mount(FACT);
        expect(screen.getByTestId('kg-node-source').textContent).toContain(L.explorerNoSource);
        expect(screen.getByTestId('kg-node-revision').textContent).toContain(L.explorerRevisionNone);
    });

    it('regression: shows the placeholder, not the details, for a missing node', () => {
        mount(MISSING);
        const panel = screen.getByRole('dialog');
        expect(within(panel).getByText(L.explorerUnavailableMissing)).toBeTruthy();
        expect(within(panel).queryByTestId('kg-node-source')).toBeNull();
        expect(within(panel).queryByRole('button', { name: L.trace })).toBeNull();
    });

    it('cannot inspect a withheld node or a ref the projection does not hold, and does not throw', () => {
        expect(() => mount(WITHHELD)).not.toThrow();
        expect(screen.queryByRole('dialog')).toBeNull();
        expect(() => mount('src:cyc::nowhere.ts')).not.toThrow();
        expect(screen.queryByRole('dialog')).toBeNull();
        expect(document.body.textContent).not.toContain('secret/keys.ts');
    });
});
