// @vitest-environment jsdom
/** A host that draws the sites draws its page again when it is told of them, and the World with it: it is told when they change, not each time the stage draws. */
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { KnowledgeGraphView } from '../KnowledgeGraphView';
import type { KnowledgeGraphLabels } from '../labels';
import { createNoopStage } from '../stage/renderer';
import { StageFactoryContext } from '../stage/host/StageFactoryContext';
import { fixtureSource, surfaceFixture } from '../testing';
import { AgentWorldSurface } from './AgentWorldSurface';
import { WorldProjectSitesContext, type WorldProjectSites } from './worldProjectSites';

afterEach(() => { cleanup(); sessionStorage.clear(); });

it('regression: the stage publishes again without telling the host of the same sites again', async () => {
    const source = fixtureSource([surfaceFixture()]);
    const factory = () => createNoopStage();
    const told: (WorldProjectSites | null)[] = [];
    const sink = (sites: WorldProjectSites | null) => { told.push(sites); };
    const world = (labels: Partial<KnowledgeGraphLabels>) => <StageFactoryContext.Provider value={factory}>
        <WorldProjectSitesContext.Provider value={sink}>
            <AgentWorldSurface stage={<KnowledgeGraphView source={source} labels={labels} />} />
        </WorldProjectSitesContext.Provider>
    </StageFactoryContext.Provider>;

    const view = render(world({}));
    await waitFor(() => expect(screen.getByTestId('agent-world-site-sign').dataset.status).toBe('ready'));
    await waitFor(() => expect(told.at(-1)?.sites).toHaveLength(1));

    const before = told.length;
    // Each new set of labels makes the stage publish all it says to the World again.
    view.rerender(world({}));
    view.rerender(world({}));
    expect(told.length).toBe(before);
    expect(new Set(told.filter((sites) => sites !== null).map((sites) => sites.selectRoot)).size).toBe(1);
});
