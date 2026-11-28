import { expect, it } from 'vitest';
import { makeGraph } from '../compute/testKit';
import type { SyncStatus } from '../types';
import { reviewAcceptance } from './reviewAcceptance';

it('applies the 5% threshold, accepts communities, and checks both source counts', () => {
    const fixture = makeGraph(20);
    const graph = { ...fixture, nodes: fixture.nodes.map((node, i) => i === 0 ? node : { ...node, badges: { communityId: i % 2 } }) };
    const sync: SyncStatus = { local: { files: 20, docs: 0 }, server: { files: 20, docs: 0 }, sources: [] };
    expect(reviewAcceptance(graph, sync)).toEqual({
        files: 20, unplaced: 1, placementPass: true, local: 20, server: 20, parityPass: true,
    });
    const smaller = { ...graph, nodes: graph.nodes.slice(0, 19) };
    expect(reviewAcceptance(smaller, { ...sync, server: { files: 21, docs: 0 } })).toMatchObject({
        unplaced: 1, placementPass: false, parityPass: false,
    });
});

it('reports the verdict as unavailable for a graph cut without an outline or a truncated server count', () => {
    const graph = makeGraph(20);
    const cut = { ...graph, stats: { ...graph.stats, truncated: true } };
    const sync: SyncStatus = { local: { files: 20, docs: 0 }, server: { files: 20, docs: 0, truncated: true }, sources: [] };
    expect(reviewAcceptance(cut, sync)).toMatchObject({ placementPass: null, parityPass: null });
    expect(reviewAcceptance(graph, null).parityPass).toBeNull();
});
