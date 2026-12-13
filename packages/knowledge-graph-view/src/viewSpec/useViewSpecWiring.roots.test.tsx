// @vitest-environment jsdom
/** The spec's root: the root on screen never answers for it, an unlisted root is answered at once, and a failed refresh still applies. */
import { describe, expect, it, vi } from 'vitest';
import { render, waitFor } from '@testing-library/react';
import { DEFAULT_KNOWLEDGE_GRAPH_LABELS as L } from '../labels';
import { surfaceFixture } from '../testing';
import type { ViewSpec } from '../types';
import type { ViewSpecReport } from './applyViewSpec';
import { useViewSpecWiring, type ViewSpecWiringArgs } from './useViewSpecWiring';

const spec: ViewSpec = { title: 'Show the map', view: 'map', pieces: [] };
const graphA = surfaceFixture('A');
const graphB = surfaceFixture('B');

interface HarnessProps {
    rootId: 'A' | 'B';
    status: string;
    scopes?: string[];
    /** The root `status` belongs to (default: the root on screen); `null` = about no root. */
    statusRootId?: string | null;
    scopesState?: 'seen' | 'fresh' | 'failed';
    /** How many stations the fold found (default 1). */
    stations?: number;
    stale?: boolean;
    refreshFailed?: boolean;
    stationsStatus?: 'computing' | 'ready' | 'failed';
    specRootId: string;
    onViewApplied(report: ViewSpecReport, spec: ViewSpec): void;
    selectRoot?(rootId: string): void;
}

function Harness({ rootId, status, scopes = ['A', 'B'], statusRootId = rootId, scopesState = 'fresh', stations = 1, stale = false, refreshFailed = false, stationsStatus = 'ready', specRootId, onViewApplied, selectRoot = vi.fn() }: HarnessProps) {
    const graph = rootId === 'A' ? graphA : graphB;
    const surface = {
        stations: { stations: Array.from({ length: stations }, (_, i) => ({ id: `s${i}` })), byId: new Map(), stationOf: new Map() }, stationsStatus,
        drill: { enterPath: vi.fn() }, setChannel: vi.fn(),
    };
    const kg = { status, statusRootId, scopesState, stale, refreshFailed, rootId, scopes: scopes.map((id) => ({ rootId: id })), lenses: [], focusRefs: vi.fn(), selectRoot };
    useViewSpecWiring({
        spec, specRootId, onViewApplied, kg, real: graph, graph, index: new Map(), surface, labels: L, cameras: ['map'], onOpenSource: undefined,
        setCamera: vi.fn(), pickLens: vi.fn(), select: vi.fn(),
    } as unknown as ViewSpecWiringArgs);
    return null;
}

describe('useViewSpecWiring: the spec\'s root', () => {
    it('regression: a terminal state of the root on screen does not answer a spec about another root, which applies after the switch', async () => {
        const onViewApplied = vi.fn();
        const selectRoot = vi.fn();
        const view = render(<Harness rootId="A" status="not-here" specRootId="B" onViewApplied={onViewApplied} selectRoot={selectRoot} />);
        await waitFor(() => expect(selectRoot).toHaveBeenCalledWith('B'));
        expect(onViewApplied).not.toHaveBeenCalled();
        view.rerender(<Harness rootId="B" status="ready" specRootId="B" onViewApplied={onViewApplied} selectRoot={selectRoot} />);
        await waitFor(() => expect(onViewApplied).toHaveBeenCalledTimes(1));
        expect((onViewApplied.mock.calls[0]![0] as ViewSpecReport).error).toBeUndefined();
    });

    it('regression: a root the host does not list is answered with the unknown-root label instead of timing out', async () => {
        const onViewApplied = vi.fn();
        render(<Harness rootId="A" status="ready" scopes={['A']} specRootId="B" onViewApplied={onViewApplied} />);
        await waitFor(() => expect(onViewApplied).toHaveBeenCalledTimes(1));
        expect((onViewApplied.mock.calls[0]![0] as ViewSpecReport).error).toBe(L.viewSpecRootUnknown);
    });

    it('regression: a failed refresh (stale, last graph still drawn) applies the spec to that graph', async () => {
        const onViewApplied = vi.fn();
        render(<Harness rootId="B" status="ready" stale refreshFailed specRootId="B" onViewApplied={onViewApplied} />);
        await waitFor(() => expect(onViewApplied).toHaveBeenCalledTimes(1));
        expect((onViewApplied.mock.calls[0]![0] as ViewSpecReport).error).toBeUndefined();
    });

    it('regression: the previous root\'s status in the render after selectRoot does not answer the spec; one answer, no error, once the new root is ready', async () => {
        const onViewApplied = vi.fn();
        const view = render(<Harness rootId="B" status="not-here" statusRootId="A" specRootId="B" onViewApplied={onViewApplied} />);
        await Promise.resolve();
        expect(onViewApplied).not.toHaveBeenCalled();
        view.rerender(<Harness rootId="B" status="loading" statusRootId="B" specRootId="B" onViewApplied={onViewApplied} />);
        await Promise.resolve();
        expect(onViewApplied).not.toHaveBeenCalled();
        view.rerender(<Harness rootId="B" status="ready" statusRootId="B" specRootId="B" onViewApplied={onViewApplied} />);
        await waitFor(() => expect(onViewApplied).toHaveBeenCalledTimes(1));
        expect((onViewApplied.mock.calls[0]![0] as ViewSpecReport).error).toBeUndefined();
    });

    it('regression: last-seen scopes that lack the root do not answer it as unknown; the fresh scopes that add it let the spec apply', async () => {
        const onViewApplied = vi.fn();
        const view = render(<Harness rootId="A" status="ready" scopes={['A']} scopesState="seen" specRootId="B" onViewApplied={onViewApplied} />);
        await Promise.resolve();
        expect(onViewApplied).not.toHaveBeenCalled();
        view.rerender(<Harness rootId="B" status="ready" scopes={['A', 'B']} scopesState="fresh" specRootId="B" onViewApplied={onViewApplied} />);
        await waitFor(() => expect(onViewApplied).toHaveBeenCalledTimes(1));
        expect((onViewApplied.mock.calls[0]![0] as ViewSpecReport).error).toBeUndefined();
    });

    it('regression: a scopes failure answers with the error title before any unknown-root check', async () => {
        const onViewApplied = vi.fn();
        render(<Harness rootId="A" status="error" statusRootId={null} scopes={[]} scopesState="failed" specRootId="B" onViewApplied={onViewApplied} />);
        await waitFor(() => expect(onViewApplied).toHaveBeenCalledTimes(1));
        expect((onViewApplied.mock.calls[0]![0] as ViewSpecReport).error).toBe(L.errorTitle);
    });

    it('regression: a scopes read that failed after a last-seen paint answers an unlisted root with the error title instead of hanging', async () => {
        const onViewApplied = vi.fn();
        render(<Harness rootId="A" status="ready" scopes={['A']} scopesState="failed" specRootId="B" onViewApplied={onViewApplied} />);
        await waitFor(() => expect(onViewApplied).toHaveBeenCalledTimes(1));
        expect((onViewApplied.mock.calls[0]![0] as ViewSpecReport).error).toBe(L.errorTitle);
    });

    it('regression: a root the fresh scopes drop after it was reached is unknown, not "changed"', async () => {
        const onViewApplied = vi.fn();
        const view = render(<Harness rootId="B" status="loading" scopes={['A', 'B']} specRootId="B" onViewApplied={onViewApplied} />);
        await Promise.resolve();
        view.rerender(<Harness rootId="A" status="loading" scopes={['A']} scopesState="fresh" specRootId="B" onViewApplied={onViewApplied} />);
        await waitFor(() => expect(onViewApplied).toHaveBeenCalledTimes(1));
        expect((onViewApplied.mock.calls[0]![0] as ViewSpecReport).error).toBe(L.viewSpecRootUnknown);
    });

    it('regression: a fold that found zero stations still applies the spec (to what the nodes allow) instead of hanging', async () => {
        const onViewApplied = vi.fn();
        render(<Harness rootId="B" status="ready" stations={0} specRootId="B" onViewApplied={onViewApplied} />);
        await waitFor(() => expect(onViewApplied).toHaveBeenCalledTimes(1));
        expect((onViewApplied.mock.calls[0]![0] as ViewSpecReport).error).toBeUndefined();
    });

    it('regression: opening another root before the spec applies answers once with the root-changed label', async () => {
        const onViewApplied = vi.fn();
        const view = render(<Harness rootId="B" status="loading" specRootId="B" onViewApplied={onViewApplied} />);
        await Promise.resolve();
        view.rerender(<Harness rootId="A" status="loading" specRootId="B" onViewApplied={onViewApplied} />);
        await waitFor(() => expect(onViewApplied).toHaveBeenCalledTimes(1));
        expect((onViewApplied.mock.calls[0]![0] as ViewSpecReport).error).toBe(L.viewSpecRootChanged);
    });

    it('regression: an idle (run-gated, nothing read) root answers with the not-run label', async () => {
        const onViewApplied = vi.fn();
        render(<Harness rootId="B" status="idle" specRootId="B" onViewApplied={onViewApplied} />);
        await waitFor(() => expect(onViewApplied).toHaveBeenCalledTimes(1));
        expect((onViewApplied.mock.calls[0]![0] as ViewSpecReport).error).toBe(L.viewSpecNotRun);
    });

    it('regression: a stale last-seen graph\'s failed station fold does not answer while the fresh read is in flight; the fresh graph then applies', async () => {
        const onViewApplied = vi.fn();
        const view = render(<Harness rootId="B" status="ready" stale stationsStatus="failed" specRootId="B" onViewApplied={onViewApplied} />);
        await Promise.resolve();
        expect(onViewApplied).not.toHaveBeenCalled();
        view.rerender(<Harness rootId="B" status="ready" stationsStatus="ready" specRootId="B" onViewApplied={onViewApplied} />);
        await waitFor(() => expect(onViewApplied).toHaveBeenCalledTimes(1));
        expect((onViewApplied.mock.calls[0]![0] as ViewSpecReport).error).toBeUndefined();
    });

    it('regression: empty fresh scopes with a spec naming a root answer the empty title, not unknown-root', async () => {
        const onViewApplied = vi.fn();
        render(<Harness rootId="A" status="empty" statusRootId={null} scopes={[]} scopesState="fresh" specRootId="B" onViewApplied={onViewApplied} />);
        await waitFor(() => expect(onViewApplied).toHaveBeenCalledTimes(1));
        expect((onViewApplied.mock.calls[0]![0] as ViewSpecReport).error).toBe(L.emptyTitle);
    });

    it('regression: a scopes failure with the root in the old list answers the error title and does not open the root', async () => {
        const onViewApplied = vi.fn();
        const selectRoot = vi.fn();
        render(<Harness rootId="A" status="error" statusRootId={null} scopes={['A', 'B']} scopesState="failed" specRootId="B" onViewApplied={onViewApplied} selectRoot={selectRoot} />);
        await waitFor(() => expect(onViewApplied).toHaveBeenCalledTimes(1));
        expect((onViewApplied.mock.calls[0]![0] as ViewSpecReport).error).toBe(L.errorTitle);
        expect(selectRoot).not.toHaveBeenCalled();
    });

    it('waits while a refresh is still running (stale, not failed)', async () => {
        const onViewApplied = vi.fn();
        render(<Harness rootId="B" status="ready" stale specRootId="B" onViewApplied={onViewApplied} />);
        await Promise.resolve();
        expect(onViewApplied).not.toHaveBeenCalled();
    });
});
