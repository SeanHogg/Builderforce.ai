// @vitest-environment jsdom
/** The world shell has exactly ONE nav column (the mockup's #zoomrail): the empty lot and a reviewed project both publish to it. */
import { render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { KnowledgeGraphView } from '../../KnowledgeGraphView';
import { fixtureSource, surfaceFixture } from '../../testing';
import { AgentWorldSurface } from '../../viewSpec/AgentWorldSurface';
import { StageFactoryContext } from '../host/StageFactoryContext';
import { createNoopStage } from '../renderer';

afterEach(() => sessionStorage.clear());

const navButton = (action: string) => screen.getByTestId('agent-world-zoomrail').querySelector<HTMLButtonElement>(`[data-nav="${action}"]`)!;

it('regression: the empty lot draws no nav column or Flat button of its own; the shell rail drives its live rig', async () => {
    const view = render(<AgentWorldSurface />);
    expect(view.container.querySelector('.aw-empty-lot')).not.toBeNull();
    expect(view.container.querySelectorAll('[data-testid="agent-world-zoomrail"]')).toHaveLength(1);
    expect(view.container.querySelector('[data-stage-nav]')).toBeNull();
    expect(view.container.querySelector('.aw-empty-lot .aw-flat')).toBeNull();
    // The lot's rig reaches the rail: its camera controls wake up.
    await waitFor(() => expect(navButton('in').hasAttribute('aria-disabled')).toBe(false));
    expect(navButton('out').hasAttribute('aria-disabled')).toBe(false);
    expect(navButton('flat').hasAttribute('aria-disabled')).toBe(false);
});

it('regression: a reviewed project in the world shell draws the rail and no stage nav column (both used to show)', async () => {
    const source = fixtureSource([surfaceFixture()]);
    render(<StageFactoryContext.Provider value={() => createNoopStage()}>
        <AgentWorldSurface stage={<KnowledgeGraphView source={source} />} />
    </StageFactoryContext.Provider>);
    await import('../host/StageHost');
    await waitFor(() => expect(document.querySelector('[data-stage-host]')).toBeTruthy());
    await waitFor(() => expect(document.querySelector('[data-stage-ready="true"]')).toBeTruthy());
    expect(document.querySelectorAll('[data-testid="agent-world-zoomrail"]')).toHaveLength(1);
    expect(document.querySelector('[data-stage-nav]')).toBeNull();
});
