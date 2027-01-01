// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { KnowledgeGraphView } from '../KnowledgeGraphView';
import { fixtureSource, surfaceFixture } from '../testing';
import { StageFactoryContext } from '../stage/host/StageFactoryContext';
import { createNoopStage } from '../stage/renderer';
import { AgentWorldSurface } from './AgentWorldSurface';
import { rangeCommit, replayCommits } from './worldGraph';

const commits = [
    { sha: 'abc1234', parent: 'base123', title: 'Route request', at: '2026-01-01', refs: ['src:sys::api/routes.ts'] },
    { sha: 'def5678', parent: 'abc1234', title: 'Save request', at: '2026-01-02', refs: ['src:sys::db/repo.ts'] },
];
afterEach(() => sessionStorage.clear());

it('regression: an embedded graph uses one drawer and real history, keeping host destinations reachable beside active place content', async () => {
    const onPlace = vi.fn();
    const replayHistory = vi.fn(() => ({ agents: [], asks: [] }));
    const source = { ...fixtureSource([surfaceFixture()]), baseline: async () => null, history: async () => ({ commits }) };
    render(<StageFactoryContext.Provider value={() => createNoopStage()}>
        <AgentWorldSurface stage={<KnowledgeGraphView source={source} />} replayHistory={replayHistory}
            places={[{ id: 'canvas:board', title: 'Canvas board' }]} onPlace={onPlace} placePanels={{ preview: <p>Deployment</p> }}
            consolidation={[{ section: 'A', was: 'App', name: 'App tabs', now: 'App kiosk tabs', go: 'ptab:preview', note: '' }]} />
    </StageFactoryContext.Provider>);
    // The stage is a lazy chunk. Wait for its import before timing the visible host assertion.
    await import('../stage/host/StageHost');
    await waitFor(() => expect(document.querySelector('[data-stage-host]')).toBeTruthy());
    expect(screen.queryByTestId('kg-header')).toBeNull();
    expect(screen.queryByTestId('kg-drawer')).toBeNull();
    fireEvent.click(screen.getByTestId('agent-world-tab-reviews'));
    await waitFor(() => expect(document.querySelector('[data-world-graph-panel] #kg-drawer-body')).toBeTruthy());
    // No Places menu: the App kiosk's own tabs open from a go-to (What's where), the host's place from the world (its search).
    const more = screen.getByTestId('agent-world-more') as HTMLDetailsElement;
    act(() => { more.open = true; more.dispatchEvent(new Event('toggle')); });
    fireEvent.click(within(more).getByTestId('agent-world-more-whatsWhere'));
    fireEvent.click(screen.getByRole('button', { name: 'App kiosk tabs' }));
    expect(screen.getByText('Deployment')).toBeTruthy();
    act(() => { more.open = true; more.dispatchEvent(new Event('toggle')); });
    fireEvent.click(within(more).getByTestId('agent-world-more-search'));
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search' }), { target: { value: 'Canvas' } });
    fireEvent.click(screen.getByRole('button', { name: 'Canvas board' }));
    expect(onPlace).toHaveBeenLastCalledWith('canvas:board');
    // The question bar renders into the HUD slot over the stage; the camera bar stays in the Views menu.
    const hud = screen.getByTestId('agent-world-hud');
    await waitFor(() => expect(hud.querySelector('[data-testid="kg-camera-row"]')).toBeTruthy());
    expect(document.querySelector('.aw-views__body [data-testid="kg-scene-overlay"]')).toBeTruthy();
    fireEvent.click(await screen.findByRole('button', { name: 'Route request · abc1234' }));
    expect(screen.getByTestId('agent-world-replay-source').textContent).toBe('Commit');
    await waitFor(() => expect(replayHistory).toHaveBeenLastCalledWith([commits[0]]));
    // Comparing: the first pick anchors, the second completes the range.
    fireEvent.click(screen.getByTestId('agent-world-replay-range'));
    const rows = screen.getAllByTestId('agent-world-replay-commit');
    fireEvent.click(rows[0]!);
    fireEvent.click(rows[rows.length - 1]!);
    await waitFor(() => expect(replayHistory).toHaveBeenLastCalledWith(commits));
    fireEvent.click(screen.getByTestId('agent-world-replay-live'));
    expect(screen.getByTestId('agent-world-replay-source').textContent).toBe('Live');
    expect(screen.queryByTestId('kg-time')).toBeNull();
});
it('regression: the site sign retries the actual failed graph read and reports unavailable history', async () => {
    const graph = surfaceFixture();
    const base = fixtureSource([graph]);
    let reachable = false;
    const load = vi.fn(async (...args: Parameters<typeof base.load>) => {
        if (!reachable) throw Error('read failed');
        return base.load(...args);
    });
    const source = { ...base, load, history: async () => { throw Error('offline'); } };
    render(<StageFactoryContext.Provider value={() => createNoopStage()}>
        <AgentWorldSurface stage={<KnowledgeGraphView source={source} />} />
    </StageFactoryContext.Provider>);
    const retry = await screen.findByTestId('agent-world-site-retry');
    const before = load.mock.calls.length;
    reachable = true;
    fireEvent.click(retry);
    await waitFor(() => expect(screen.getByTestId('agent-world-site-sign').dataset.status).toBe('ready'));
    expect(load.mock.calls.length).toBeGreaterThan(before);
    expect(within(screen.getByTestId('agent-world-timeline')).getByText('No commits to show.')).toBeTruthy();
    expect(screen.queryAllByTestId('agent-world-replay-commit')).toHaveLength(0);
});
it('regression: range comparison covers each touched file and the earliest parent, including reverse scrubs', () => {
    const range = replayCommits(commits, { mode: 'range', from: 'def5678', to: 'abc1234' });
    expect(rangeCommit(range)).toMatchObject({ sha: 'def5678', parent: 'base123', refs: [...commits[0]!.refs, ...commits[1]!.refs] });
    expect(replayCommits(commits, { mode: 'range', from: 'outside', to: 'abc1234' })).toEqual([]);
});
