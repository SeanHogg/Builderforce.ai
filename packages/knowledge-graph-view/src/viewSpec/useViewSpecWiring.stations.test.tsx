// @vitest-environment jsdom
/** A station fold that throws answers the requested view with an error instead of leaving the ask to hang. */
import { describe, expect, it, vi } from 'vitest';
import { render, waitFor } from '@testing-library/react';
import { DEFAULT_KNOWLEDGE_GRAPH_LABELS as L } from '../labels';
import { surfaceFixture } from '../testing';
import type { ViewSpec } from '../types';
import type { ViewSpecReport } from './applyViewSpec';
import { useViewSpecWiring, type ViewSpecWiringArgs } from './useViewSpecWiring';

const graph = surfaceFixture();
const spec: ViewSpec = { title: 'Show the map', view: 'map', pieces: [] };

function Harness({ stationsStatus, onViewApplied }: { stationsStatus: 'computing' | 'ready' | 'failed'; onViewApplied(report: ViewSpecReport, spec: ViewSpec): void }) {
    const surface = {
        stations: { stations: [], byId: new Map(), stationOf: new Map() }, stationsStatus,
        drill: { enterPath: vi.fn() }, setChannel: vi.fn(),
    };
    const kg = { status: 'ready', stale: false, rootId: graph.scope.rootId, scopes: [], lenses: [], focusRefs: vi.fn(), selectRoot: vi.fn() };
    useViewSpecWiring({
        spec, specRootId: undefined, onViewApplied, kg, real: graph, graph, index: new Map(), surface, labels: L, cameras: ['map'], onOpenSource: undefined,
        setCamera: vi.fn(), pickLens: vi.fn(), select: vi.fn(),
    } as unknown as ViewSpecWiringArgs);
    return null;
}

describe('useViewSpecWiring: the stations fold', () => {
    it('regression: a station fold that failed answers the spec with the localized error instead of hanging', async () => {
        const onViewApplied = vi.fn();
        render(<Harness stationsStatus="failed" onViewApplied={onViewApplied} />);
        await waitFor(() => expect(onViewApplied).toHaveBeenCalledTimes(1));
        const [report, asked] = onViewApplied.mock.calls[0] as [ViewSpecReport, ViewSpec];
        expect(report).toMatchObject({ drawn: 0, error: L.viewSpecStationsFailed });
        expect(asked).toBe(spec);
    });

    it('waits while the stations are still computing', async () => {
        const onViewApplied = vi.fn();
        render(<Harness stationsStatus="computing" onViewApplied={onViewApplied} />);
        await Promise.resolve();
        expect(onViewApplied).not.toHaveBeenCalled();
    });
});
