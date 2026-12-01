/**
 * The station card on the stage, end to end through the stage host (PRD 43 B8: migrated from the SVG map's
 * `TransitMap.card.test.tsx` and `TransitCamera.drill.test.tsx`). The host draws the Map camera with the no-op renderer
 * (the test setup's renderer port); a station's a11y proxy opens its docked note card, the card's actions run on the
 * surface and the drill while the card stays with the pick, and inside a drilled level the card and the question work on
 * THAT level's stations.
 */
import { describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { DEFAULT_KNOWLEDGE_GRAPH_LABELS as L, fillTemplate } from '../../labels';
import { LENSES } from '../../lenses';
import { surfaceFixture } from '../../testing';
import { CAMERAS } from '../../surface/cameras';
import type { SceneProps } from '../../surface/registry';
import { useSurface, type SurfaceModel } from '../../surface/useSurface';
import { StageFactoryContext } from '../host/StageFactoryContext';
import StageHost from '../host/StageHost';
import { createNoopStage } from '../renderer';

const graph = surfaceFixture();
const LIST = CAMERAS.find((c) => c.fallback)!.component!;
const seen: { surface?: SurfaceModel } = {};

function mount(over: Partial<SceneProps> = {}) {
    function Harness() {
        const surface = useSurface(graph, null);
        seen.surface = surface;
        return (
            <StageHost
                camera="map" fallback={LIST} mode="transit" graph={graph} drawn={{ nodes: graph.nodes, edges: graph.edges }} lens={LENSES.structure} labels={L}
                rootTitle="sys" selected={null} focus={[]} reducedMotion surface={surface} onSelect={vi.fn()} onShow={vi.fn()} {...over}
            />
        );
    }
    return render(
        <StageFactoryContext.Provider value={() => createNoopStage()}>
            <Harness />
        </StageFactoryContext.Provider>,
    );
}

const stationId = (name: string) => seen.surface!.stations.stations.find((s) => s.name === name)!.id;
const proxy = (key: string) => waitFor(() => {
    const el = document.querySelector<HTMLElement>(`[data-stage-proxies] [data-id="${key}"]`);
    expect(el).not.toBeNull();
    return el!;
});
const openCard = async (key: string) => { fireEvent.click(await proxy(key)); };

describe('the station card on the stage (migrated from the SVG map)', () => {
    it('opens docked from the station\'s proxy with its actions; Who calls and API run and the card stays with the pick; Escape closes', async () => {
        mount();
        const api = `st:${await waitFor(() => stationId('API'))}`;
        await openCard(api);
        expect(seen.surface!.station?.name).toBe('API');
        const card = () => document.querySelector('[data-note-card="station"]');
        expect(screen.getByRole('region', { name: 'API' })).toBe(card());

        fireEvent.click(screen.getByRole('button', { name: L.surface.map.card.whoCalls }));
        // 35cf25845 (2026-11-27): Who calls TOGGLES the callers on the picture (toggleCallers in useStageWiring) instead of asking
        // the surface question 'callers'; its pressed state is the answer.
        expect(screen.getByRole('button', { name: L.surface.map.card.whoCalls }).getAttribute('aria-pressed')).toBe('true');
        // The note card belongs to the pick, not to one action: it stays open.
        expect(card()).not.toBeNull();

        fireEvent.click(screen.getByRole('button', { name: L.surface.map.card.apiContract }));
        expect(seen.surface!.panel).toBe('api');

        fireEvent.keyDown(document, { key: 'Escape' });
        await waitFor(() => expect(card()).toBeNull());
    });

    it('unfolds a station and folds it again from its card', async () => {
        mount();
        await openCard(`st:${await waitFor(() => stationId('API'))}`);
        fireEvent.click(screen.getByRole('button', { name: fillTemplate(L.surface.map.card.unfold, { count: 2 }) }));
        fireEvent.click(await screen.findByRole('button', { name: L.surface.map.card.fold }));
        expect(await screen.findByRole('button', { name: fillTemplate(L.surface.map.card.unfold, { count: 2 }) })).toBeTruthy();
    });

    it('Go inside drills: the package\'s own files are on show, "Out" goes up, and Who calls selects the file in that level', async () => {
        mount();
        await openCard(`st:${await waitFor(() => stationId('API'))}`);
        fireEvent.click(screen.getByRole('button', { name: L.surface.map.card.goInside }));
        await waitFor(() => expect(seen.surface!.drill.view?.level).toBe('package'));
        expect(seen.surface!.drill.canOut).toBe(true);

        const file = seen.surface!.drill.view!.stations.stations.find((s) => s.name === 'useCase.ts')!;
        // The level scene (0c767de6c, 2026-11-28) swaps the proxies once more after the drill lands. The swap is done when the level's
        // leaf stations (`st:` proxies) are on the layer too; clicking before that can reach a proxy the swap has already replaced.
        const leaf = [...seen.surface!.drill.view!.leaves].find((id) => seen.surface!.drill.view!.stations.byId.has(id))!;
        await proxy(`st:${leaf}`);
        await openCard(`node:${file.refs[0]}`);
        expect(await screen.findByRole('region', { name: 'useCase.ts' })).toBeTruthy();
        fireEvent.click(screen.getByRole('button', { name: L.surface.map.card.whoCalls }));
        expect(screen.getByRole('button', { name: L.surface.map.card.whoCalls }).getAttribute('aria-pressed')).toBe('true'); // 35cf25845: a toggle, not the 'callers' question
        expect(seen.surface!.drill.selected).toBe(file.id);

        act(() => seen.surface!.drill.out());
        await waitFor(() => expect(seen.surface!.drill.view).toBeNull());
    });
});
