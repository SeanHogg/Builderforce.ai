/**
 * The Changes sheet's edited shapes reach the stage through the comparison's diff seam (AE-G084): the markPaint request's `diff`, never a MarkSet input.
 * An open comparison's own diff wins over them.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, waitFor } from '@testing-library/react';
import { DEFAULT_KNOWLEDGE_GRAPH_LABELS as L } from '../../labels';
import { LENSES } from '../../lenses';
import { surfaceFixture } from '../../testing';
import { CAMERAS } from '../../surface/cameras';
import { changePaint } from '../../surface/changes/changeModel';
import { compareView, type CompareView } from '../../surface/compareModel';
import { useSurface } from '../../surface/useSurface';
import type { Commit } from '../../types';
import type { DiffKind } from '../../compute/compare';
import { createNoopStage } from '../renderer';
import { StageFactoryContext } from './StageFactoryContext';
import StageHost from './StageHost';

const calls = vi.hoisted(() => [] as Array<{ kind: string; input: Record<string, unknown> }>);
vi.mock('../../compute/useComputed', async (importOriginal) => {
    const actual = await importOriginal<typeof import('../../compute/useComputed')>();
    return { ...actual, useComputed: ((kind: string, input: Record<string, unknown>, ...rest: unknown[]) => { calls.push({ kind, input }); return (actual.useComputed as (...a: unknown[]) => unknown)(kind, input, ...rest); }) as typeof actual.useComputed };
});

const graph = surfaceFixture();
const LIST = CAMERAS.find((c) => c.fallback)!.component!;
const edited = changePaint(graph.scope.rootId, [{ path: 'web/page.tsx', status: 'modified' }]);

const commit: Commit = { sha: 'b'.repeat(40), title: 'tweak main', at: '2026-01-01T00:00:00Z', refs: [`src:${graph.scope.rootId}::web/main.tsx`] };
const comparing: CompareView = compareView({ source: 'commit', side: 'after', commit }, null, { before: commit.sha, after: null });

function Harness({ changesPaint, compare = null }: { changesPaint: ReadonlyMap<string, DiffKind> | null; compare?: CompareView | null }) {
    const surface = useSurface(graph, null);
    return (
        <StageHost
            camera="map" fallback={LIST} mode="transit" graph={graph} drawn={{ nodes: graph.nodes, edges: graph.edges }} lens={LENSES.structure} labels={L}
            rootTitle="sys" selected={null} focus={[]} reducedMotion surface={surface} onSelect={vi.fn()} onShow={vi.fn()} changesPaint={changesPaint} compare={compare}
        />
    );
}
const tree = (changesPaint: ReadonlyMap<string, DiffKind> | null, compare: CompareView | null = null) => (
    <StageFactoryContext.Provider value={() => createNoopStage()}>
        <Harness changesPaint={changesPaint} compare={compare} />
    </StageFactoryContext.Provider>
);
const paints = () => calls.filter((c) => c.kind === 'markPaint');

beforeEach(() => { calls.length = 0; });

describe('StageHost: the Changes sheet paints edited shapes through the diff seam', () => {
    it('regression: with changes paint the markPaint request carries the edited ids, and without it carries none', async () => {
        const { rerender } = render(tree(null));
        await waitFor(() => expect(paints().length).toBeGreaterThan(0));
        expect(paints().every((c) => !c.input['diff'])).toBe(true);

        calls.length = 0;
        rerender(tree(edited));
        await waitFor(() => expect(paints().some((c) => !!c.input['diff'])).toBe(true));
        const diff = paints().map((c) => c.input['diff']).find(Boolean) as Array<[string, string]>;
        expect(diff).toContainEqual([`src:${graph.scope.rootId}::web/page.tsx`, 'changed']);
        for (const c of calls.filter((x) => x.kind === 'markSet')) expect(Object.keys(c.input).sort()).toEqual(['graph', 'strings']);
    });

    it('regression: an open comparison\'s diff wins over the changes paint', async () => {
        render(tree(edited, comparing));
        await waitFor(() => expect(paints().some((c) => !!c.input['diff'])).toBe(true));
        const diff = paints().map((c) => c.input['diff']).find(Boolean) as Array<[string, string]>;
        expect(diff.map(([ref]) => ref)).toContain(`src:${graph.scope.rootId}::web/main.tsx`);
        expect(diff.map(([ref]) => ref)).not.toContain(`src:${graph.scope.rootId}::web/page.tsx`);
    });
});
