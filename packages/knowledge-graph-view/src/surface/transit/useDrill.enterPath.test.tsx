// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import type { KNode, KnowledgeGraph } from '@seanhogg/builderforce-memory/knowledge';
import { surfaceFixture } from '../../testing';
import { DEFAULT_KNOWLEDGE_GRAPH_LABELS as L } from '../../labels';
import { depthCrumbs } from '../DepthTrail';
import { buildStations, type StationModel } from '../stations';
import { trailBelowRoot } from './levelFrames';
import { USE_CASE } from './testFixtures';
import { useDrill } from './useDrill';

/** The surface graph with `api` as an app (it holds a manifest). */
const base = surfaceFixture();
const manifest: KNode = { ref: 'src:sys::api/package.json' as KNode['ref'], kind: 'file', label: 'api/package.json', pack: 'code', importance: 0.1, origin: 'extracted' };
const graph: KnowledgeGraph = { ...base, nodes: [...base.nodes, manifest] };
const built = buildStations(graph);
const apiId = built.stations.find((s) => s.name === 'API')!.id;

/** The world with the API station and `others` more stations in the app `api`. */
function worldWith(others: number): StationModel {
    const rest = built.stations.filter((s) => s.id !== apiId).slice(0, others).map((s) => s.id);
    const stations = built.stations.map((s) => ({ ...s, system: undefined, app: s.id === apiId || rest.includes(s.id) ? 'api' : undefined }));
    return { ...built, stations, byId: new Map(stations.map((s) => [s.id, s] as const)) };
}

describe('a jump straight to a nested station', () => {
    const world = worldWith(1);

    it('regression: stands on the parent app, so out climbs one level at a time', () => {
        const { result } = renderHook(() => useDrill(graph, world));
        act(() => result.current.enterPath(apiId));
        expect(result.current.stack.map((f) => f.level)).toEqual(['app', 'package']);
        act(() => result.current.out());
        expect(result.current.stack.map((f) => f.ref)).toEqual(['api']);
    });

    it('a file opened directly keeps the parents too', () => {
        const { result } = renderHook(() => useDrill(graph, world));
        act(() => result.current.openFile!(USE_CASE));
        expect(result.current.stack.map((f) => f.level)).toEqual(['app', 'package', 'class']);
    });

    it('leaves out a parent that holds only this station (the skip rule would enter it again)', () => {
        const alone = worldWith(0);
        const { result } = renderHook(() => useDrill(graph, alone));
        act(() => result.current.enterPath(apiId));
        expect(result.current.stack.map((f) => f.level)).toEqual(['package']);
    });
});

describe('the trail below the root', () => {
    const stack = [{ level: 'app', ref: 'api', name: 'api' }, { level: 'package', ref: apiId, name: 'API' }] as const;
    const [, ...crumbs] = depthCrumbs(stack, 'Root', L.surface.depth);

    it('says a stood app once, and a group with no frame climbs to the frame above it', () => {
        const trail = trailBelowRoot(stack, crumbs, [{ id: 'app:api', name: 'api' }, { id: 'layer:domain', name: 'Domain' }]);
        expect(trail.map((c) => [c.name, c.depth])).toEqual([['api', 1], ['Domain', 1], ['API', 2]]);
    });
});
