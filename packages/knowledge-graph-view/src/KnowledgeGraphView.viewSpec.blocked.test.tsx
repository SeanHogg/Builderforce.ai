// @vitest-environment jsdom
/** A viewSpec over a graph that will never be ready is answered with that state's own words, one naming an unlisted root is answered as unknown, and one asked of another listed root waits for that root. */
import { describe, expect, it, vi } from 'vitest';
import { render, waitFor } from '@testing-library/react';
import { KnowledgeGraphView } from './KnowledgeGraphView';
import { DEFAULT_KNOWLEDGE_GRAPH_LABELS as L } from './labels';
import { codeFixture, fixtureSource } from './testing';
import type { KnowledgeGraphSource, ViewSpec } from './types';
import type { ViewSpecReport } from './viewSpec/applyViewSpec';
import { StageFactoryContext } from './stage/host/StageFactoryContext';
import { createNoopStage } from './stage/renderer';
import { planViewSpec } from './viewSpec/applyViewSpec';

const spec: ViewSpec = { title: 'Show the list', view: 'list', pieces: [] };

function mount(source: KnowledgeGraphSource, onViewApplied: (report: ViewSpecReport, spec: ViewSpec) => void, viewSpecRootId?: string) {
    return render(
        <StageFactoryContext.Provider value={() => createNoopStage()}>
            <div style={{ height: 600 }}>
                <KnowledgeGraphView source={source} viewSpec={spec} {...(viewSpecRootId ? { viewSpecRootId } : {})} onViewApplied={onViewApplied} />
            </div>
        </StageFactoryContext.Provider>,
    );
}

describe('viewSpec over a graph that is not ready', () => {
    it('regression: an empty source answers the ask with the empty state\'s title instead of leaving it to time out', async () => {
        const onViewApplied = vi.fn();
        mount(fixtureSource([]), onViewApplied);
        await waitFor(() => expect(onViewApplied).toHaveBeenCalledTimes(1));
        const [report, asked] = onViewApplied.mock.calls[0] as [ViewSpecReport, ViewSpec];
        expect(report).toMatchObject({ drawn: 0, error: L.emptyTitle });
        expect(asked).toBe(spec);
    });

    it('regression: a graph that fails to load answers with the load-failed title', async () => {
        const onViewApplied = vi.fn();
        mount({ ...fixtureSource([codeFixture('fixture-root')]), load: async () => null }, onViewApplied);
        await waitFor(() => expect(onViewApplied).toHaveBeenCalledTimes(1));
        expect((onViewApplied.mock.calls[0]![0] as ViewSpecReport).error).toBe(L.loadFailedTitle);
    });

    it('regression: a spec asked of a root the host does not list is not applied to the root that is loaded, and is answered as unknown', async () => {
        const onViewApplied = vi.fn();
        mount(fixtureSource([codeFixture('fixture-root')]), onViewApplied, 'some-other-root');
        await waitFor(() => expect(onViewApplied).toHaveBeenCalledTimes(1));
        expect((onViewApplied.mock.calls[0]![0] as ViewSpecReport)).toMatchObject({ drawn: 0, error: L.viewSpecRootUnknown });
    });

    it('applies once the loaded graph is the root the spec named', async () => {
        const onViewApplied = vi.fn();
        mount(fixtureSource([codeFixture('fixture-root')]), onViewApplied, 'fixture-root');
        await waitFor(() => expect(onViewApplied).toHaveBeenCalledTimes(1));
        expect((onViewApplied.mock.calls[0]![0] as ViewSpecReport).error).toBeUndefined();
    });
});

describe('planViewSpec on a truncated graph', () => {
    const ctx = (loaded: string[]) => ({
        cameras: ['list'], lenses: [], hasRef: () => true, isLoaded: (ref: string) => loaded.includes(ref), stationOf: () => undefined, pathOf: () => undefined, canOpenSource: false,
    });

    it('regression: a ref the truncated graph merely accepts is pending, not drawn', () => {
        const { report } = planViewSpec({ ...spec, highlight: ['a', 'b'] }, ctx(['a']));
        expect(report.drawn).toBe(1);
        expect(report.pending).toEqual(['b']);
        expect(report.notFound).toEqual([]);
    });

    it('has no pending field when every ref is loaded', () => {
        expect(planViewSpec({ ...spec, highlight: ['a'] }, ctx(['a'])).report.pending).toBeUndefined();
    });
});
