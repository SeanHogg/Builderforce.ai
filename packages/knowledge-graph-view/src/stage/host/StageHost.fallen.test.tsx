/** The stage tells its host when it fell back to the List (nothing is painted then), and when it draws. */
import { describe, expect, it, vi } from 'vitest';
import { render, waitFor } from '@testing-library/react';
import { DEFAULT_KNOWLEDGE_GRAPH_LABELS as L } from '../../labels';
import { LENSES } from '../../lenses';
import { surfaceFixture } from '../../testing';
import { CAMERAS } from '../../surface/cameras';
import { useSurface } from '../../surface/useSurface';
import type { StageRenderer } from '../renderer';
import { createNoopStage } from '../renderer';
import { StageFactoryContext } from './StageFactoryContext';
import StageHost from './StageHost';

const graph = surfaceFixture();
const LIST = CAMERAS.find((c) => c.fallback)!.component!;

function Harness({ onStageFallen }: { onStageFallen(fallen: boolean): void }) {
    const surface = useSurface(graph, null);
    return (
        <StageHost
            camera="map" fallback={LIST} mode="transit" graph={graph} drawn={{ nodes: graph.nodes, edges: graph.edges }} lens={LENSES.structure} labels={L}
            rootTitle="sys" selected={null} focus={[]} reducedMotion surface={surface} onSelect={vi.fn()} onShow={vi.fn()} onStageFallen={onStageFallen}
        />
    );
}
const tree = (factory: () => StageRenderer | null, onStageFallen: (fallen: boolean) => void) => (
    <StageFactoryContext.Provider value={factory}><Harness onStageFallen={onStageFallen} /></StageFactoryContext.Provider>
);

describe('StageHost onStageFallen', () => {
    it('regression: reports true when the host cannot draw the stage (no WebGL)', async () => {
        const seen = vi.fn();
        render(tree(() => null, seen));
        await waitFor(() => expect(seen).toHaveBeenCalledWith(true));
    });

    it('reports false while the stage draws', async () => {
        const seen = vi.fn();
        render(tree(() => createNoopStage(), seen));
        await waitFor(() => expect(seen).toHaveBeenCalledWith(false));
        expect(seen).not.toHaveBeenCalledWith(true);
    });
});
