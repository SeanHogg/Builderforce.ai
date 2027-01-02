// @vitest-environment jsdom
/** regression: a session of another project loaded that project's city, and the 3D stage started again with it. */
import { cleanup, render, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { KnowledgeGraphView } from '../KnowledgeGraphView';
import type { KnowledgeGraphSource } from '../source';
import { StageFactoryContext } from '../stage/host/StageFactoryContext';
import { createNoopStage } from '../stage/renderer';
import { fixtureSource, surfaceFixture } from '../testing';
import { AgentWorldSurface } from '../viewSpec/AgentWorldSurface';
import { useKeptStage } from './useKeptStage';

afterEach(() => { cleanup(); sessionStorage.clear(); localStorage.clear(); });

describe('whether the stage that is up goes on without a graph', () => {
    const hook = (inWorld = true) => renderHook(({ graph, onStage }) => useKeptStage(inWorld, graph, onStage), { initialProps: { graph: false, onStage: true } });

    it('only after one was drawn, and until the next one is', () => {
        const { result, rerender } = hook();
        expect(result.current).toBe(false);
        rerender({ graph: true, onStage: true });
        expect(result.current).toBe(false);
        rerender({ graph: false, onStage: true });
        expect(result.current).toBe(true);
        // For as long as it takes: a project nobody reviewed never brings one.
        rerender({ graph: false, onStage: true });
        expect(result.current).toBe(true);
        rerender({ graph: true, onStage: true });
        expect(result.current).toBe(false);
    });

    it('not outside the World, and not once the view on show is no longer the stage\'s', () => {
        const page = hook(false);
        page.rerender({ graph: true, onStage: true });
        page.rerender({ graph: false, onStage: true });
        expect(page.result.current).toBe(false);
        const world = hook();
        world.rerender({ graph: true, onStage: true });
        world.rerender({ graph: true, onStage: false });
        world.rerender({ graph: false, onStage: true });
        expect(world.result.current).toBe(false);
    });
});

describe('the World of a session of another project', () => {
    const stage = () => document.querySelector('[data-stage]');
    const ready = () => waitFor(() => expect(document.querySelector('[data-stage-ready="true"]')).toBeTruthy());

    async function inWorld(first: KnowledgeGraphSource) {
        const factory = vi.fn(() => createNoopStage());
        const world = (source: KnowledgeGraphSource) => (
            <StageFactoryContext.Provider value={factory}><AgentWorldSurface stage={<KnowledgeGraphView source={source} />} /></StageFactoryContext.Provider>
        );
        const view = render(world(first));
        await import('../stage/host/StageHost');
        await ready();
        return { factory, show: (source: KnowledgeGraphSource) => view.rerender(world(source)) };
    }

    it('regression: stands on the same 3D stage, while its city is read and after', async () => {
        const { factory, show } = await inWorld(fixtureSource([surfaceFixture('one')]));
        const element = stage(), asked = factory.mock.calls.length;
        const next = fixtureSource([surfaceFixture('two')]), load = next.load.bind(next);
        let arrive = (): void => undefined;
        const waits = new Promise<void>((resolve) => { arrive = resolve; });
        const loaded = vi.fn();
        next.load = async (...args) => { await waits; const graph = await load(...args); loaded(); return graph; };
        show(next);
        expect(stage()).toBe(element);
        arrive();
        await waitFor(() => expect(loaded).toHaveBeenCalled());
        await ready();
        expect(stage()).toBe(element);
        expect(factory).toHaveBeenCalledTimes(asked);
    });

    it('regression: and where that project has no city yet', async () => {
        const { factory, show } = await inWorld(fixtureSource([surfaceFixture('one')]));
        const element = stage(), asked = factory.mock.calls.length;
        const none = fixtureSource([]), scopes = vi.spyOn(none, 'scopes');
        show(none);
        await waitFor(() => expect(scopes).toHaveBeenCalled());
        await Promise.resolve();
        expect(stage()).toBe(element);
        expect(factory).toHaveBeenCalledTimes(asked);
    });
});
