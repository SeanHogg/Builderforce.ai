// @vitest-environment jsdom
/** A project whose knowledge cannot be read takes its city away, never the ground, the sessions on it or the way round it. */
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { KnowledgeGraphView } from '../KnowledgeGraphView';
import { createNoopStage } from '../stage/renderer';
import { StageFactoryContext } from '../stage/host/StageFactoryContext';
import { laySessions } from '../stage/world/sessions/sessionGround';
import { fixtureSource, surfaceFixture } from '../testing';
import { AGENT_WORLD_COPY_EN as copy } from './agentWorldCopy';
import { AgentWorldSurface } from './AgentWorldSurface';
import type { WorldSessions } from './sessions/worldSessions';

afterEach(() => { cleanup(); sessionStorage.clear(); });

const sessions: WorldSessions = {
    list: laySessions([{ id: '1', title: 'Plan', createdAt: '2027-01-01', worldArea: null, objectCount: 3, extent: null, needsYou: 0, running: false, canEdit: true }]),
    entered: null, taken: [], enter: () => {}, setArea: () => Promise.resolve({ ok: true }),
};
const sign = () => screen.getByTestId('agent-world-site-sign');
const lot = () => document.querySelector<HTMLElement>('.aw-empty-lot');

it.each(['scopes', 'load'] as const)('regression: where its %s cannot be read, the ground and the sessions stay, and the site sign alone says so', async (part) => {
    const base = fixtureSource([surfaceFixture()]);
    let reachable = false;
    const refused = async () => { throw Error('403'); };
    const source = {
        ...base,
        scopes: () => (part === 'scopes' && !reachable ? refused() : base.scopes()),
        load: (...args: Parameters<typeof base.load>) => (part === 'load' && !reachable ? refused() : base.load(...args)),
    };
    render(<StageFactoryContext.Provider value={() => createNoopStage()}>
        <AgentWorldSurface stage={<KnowledgeGraphView source={source} />} sessions={sessions} />
    </StageFactoryContext.Provider>);
    await waitFor(() => expect(sign().dataset.status).toBe('load-failed'));
    await waitFor(() => expect(lot()).not.toBeNull());
    expect(within(lot()!).getByRole('region', { name: copy.sessionsOnGround }).textContent).toContain('Plan');
    expect(screen.queryByTestId('agent-world-veil')).toBeNull();
    expect(sign().textContent).toContain(copy.loadFailed);

    reachable = true;
    fireEvent.click(screen.getByTestId('agent-world-site-retry'));
    await waitFor(() => expect(sign().dataset.status).toBe('ready'));
    await waitFor(() => expect(lot()).toBeNull());
});
