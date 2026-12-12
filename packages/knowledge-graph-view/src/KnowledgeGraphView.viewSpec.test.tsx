// @vitest-environment jsdom
/** A `viewSpec` prop (an agent's `visualizer_show`, a dossier link) is applied once the graph is ready, and the view says what it did. */
import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { KnowledgeGraphView } from './KnowledgeGraphView';
import { codeFixture, fixtureSource } from './testing';
import type { ViewSpec } from './types';
import type { ViewSpecReport } from './viewSpec/applyViewSpec';
import { StageFactoryContext } from './stage/host/StageFactoryContext';
import { createNoopStage } from './stage/renderer';

const spec = (over: Partial<ViewSpec> = {}): ViewSpec => ({ title: 'Show the list', view: 'list', pieces: [], ...over });

function mount(viewSpec: ViewSpec | undefined, onViewApplied: (report: ViewSpecReport) => void) {
    const source = fixtureSource([codeFixture('fixture-root')]);
    const view = (s: ViewSpec | undefined) => (
        <StageFactoryContext.Provider value={() => createNoopStage()}>
            <div style={{ height: 600 }}><KnowledgeGraphView source={source} {...(s ? { viewSpec: s } : {})} onViewApplied={onViewApplied} /></div>
        </StageFactoryContext.Provider>
    );
    const out = render(view(viewSpec));
    return { ...out, again: (s: ViewSpec | undefined) => out.rerender(view(s)) };
}

describe('KnowledgeGraphView viewSpec', () => {
    it('regression: applies a viewSpec once the graph is ready and reports it through onViewApplied', async () => {
        const onViewApplied = vi.fn();
        mount(spec(), onViewApplied);
        await waitFor(() => expect(onViewApplied).toHaveBeenCalledTimes(1));
        const report = onViewApplied.mock.calls[0]![0] as ViewSpecReport;
        expect(report.applied).toContain('view');
        expect(report.notFound).toEqual([]);
        // The camera the spec named is the one drawn.
        await waitFor(() => expect(screen.getByTestId('kg-list')).toBeTruthy());
    });

    it('regression: names a ref the graph does not have in notFound', async () => {
        const onViewApplied = vi.fn();
        mount(spec({ select: 'src:fixture-root::no/such/file.ts' }), onViewApplied);
        await waitFor(() => expect(onViewApplied).toHaveBeenCalled());
        expect((onViewApplied.mock.calls[0]![0] as ViewSpecReport).notFound).toEqual(['select:src:fixture-root::no/such/file.ts']);
    });

    it('regression: applies again when the spec changes identity, not when it is the same object', async () => {
        const onViewApplied = vi.fn();
        const first = spec();
        const view = mount(first, onViewApplied);
        await waitFor(() => expect(onViewApplied).toHaveBeenCalledTimes(1));
        view.again(first);
        expect(onViewApplied).toHaveBeenCalledTimes(1);
        view.again(spec({ title: 'Another' }));
        await waitFor(() => expect(onViewApplied).toHaveBeenCalledTimes(2));
    });

    it('reports nothing when there is no spec', async () => {
        const onViewApplied = vi.fn();
        mount(undefined, onViewApplied);
        await waitFor(() => expect(document.querySelector('[data-stage-host]')).toBeTruthy());
        expect(onViewApplied).not.toHaveBeenCalled();
    });
});
