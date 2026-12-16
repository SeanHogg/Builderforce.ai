// @vitest-environment jsdom
import { StrictMode } from 'react';
import { render } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { AgentWorldSurface } from '../../viewSpec/AgentWorldSurface';
import { EMPTY_GRAPH } from '../../emptyGraph';
import { buildStageModel } from '../../compute/tasks/stageModel';
import { placeWorld } from '../../compute/tasks/placement/world';
import { StageFactoryContext } from '../host/StageFactoryContext';
import { createNoopStage, type StageRenderer } from '../renderer';
import { Stage } from '../Stage';
import { EmptyAgentLot } from './EmptyAgentLot';
import { useRegisterStage } from '../stageRegistry';

afterEach(() => sessionStorage.clear());

/** A host's code-city stage: the real `Stage` at the world level, on the no-op renderer jsdom draws with. */
function CodeCity() {
    const model = buildStageModel(EMPTY_GRAPH);
    const placement = placeWorld(EMPTY_GRAPH, model, { graph: 0, generation: model.marks.generation, camera: 'world', drill: null,
        viewportBand: 0, pins: [], pathId: null, unfolded: null, lod: 0 });
    return <Stage renderer={createNoopStage()} marks={model.marks} placement={placement} paint={null} colors={null}
        width={400} height={300} reducedMotion selected={null} onSelect={() => {}} />;
}

it('regression: a supplied stage with no agent activity is never covered by the empty lot (AE-G107)', () => {
    // The web Canvas passes no worldState: the stage registered only through agent activity, so an idle site laid the opaque
    // empty lot over the code city.
    const view = render(<AgentWorldSurface stage={<CodeCity />} site={{ status: 'idle' }} />);
    expect(view.container.querySelector('.aw-empty-lot')).toBeNull();
    expect(view.container.querySelectorAll('[data-stage]')).toHaveLength(1);
});

/** A stage host showing its List fallback (no WebGL, a lost context): it draws no Stage but still counts. */
function ListFallbackHost() {
    useRegisterStage(true);
    return <ul data-testid="list-fallback" />;
}

it('regression: a stage host whose stage fell back to the List is not covered by the empty lot either', () => {
    const view = render(<AgentWorldSurface stage={<ListFallbackHost />} site={{ status: 'empty' }} />);
    expect(view.container.querySelector('.aw-empty-lot')).toBeNull();
    expect(view.getByTestId('list-fallback')).toBeTruthy();
});

it('regression: with no stage the empty lot shows, with or without agent activity', () => {
    const idle = render(<AgentWorldSurface site={{ status: 'idle' }} />);
    expect(idle.container.querySelector('.aw-empty-lot')).not.toBeNull();
    idle.unmount();
    const active = render(<AgentWorldSurface worldState={{ agents: [], asks: [] }} site={{ status: 'empty' }} />);
    expect(active.container.querySelector('.aw-empty-lot')).not.toBeNull();
});

it("regression: the empty lot draws with the host's live renderer, never one its own cleanup disposed", () => {
    const made: { renderer: StageRenderer; disposed: boolean; usedAfterDispose: boolean }[] = [];
    const factory = (): StageRenderer => {
        const renderer = createNoopStage();
        const entry = { renderer, disposed: false, usedAfterDispose: false };
        const { dispose, setMarks, setPlacement } = renderer;
        renderer.dispose = () => { entry.disposed = true; dispose.call(renderer); };
        renderer.setMarks = (...args) => { if (entry.disposed) entry.usedAfterDispose = true; setMarks.apply(renderer, args); };
        renderer.setPlacement = (...args) => { if (entry.disposed) entry.usedAfterDispose = true; setPlacement.apply(renderer, args); };
        made.push(entry);
        return renderer;
    };
    // StrictMode runs every effect twice (mount, cleanup, mount), as a re-shown lot does.
    const view = render(<StrictMode><StageFactoryContext.Provider value={factory}><EmptyAgentLot /></StageFactoryContext.Provider></StrictMode>);
    expect(view.container.querySelector('[data-stage="none"]')).not.toBeNull();
    expect(made.some(entry => entry.usedAfterDispose)).toBe(false);
    expect(made.filter(entry => !entry.disposed)).toHaveLength(1);
    view.unmount();
    expect(made.every(entry => entry.disposed)).toBe(true);
});
