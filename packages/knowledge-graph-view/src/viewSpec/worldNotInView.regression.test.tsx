// @vitest-environment jsdom
/** The HUD's "+N not in this view" comes from what the World draws, and an ask card is answered with Allow or Not now. */
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { useContext, useEffect } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
import type { WorldActivityState } from '@builderforce/agent-world/stage';
import { AgentWorldSurface } from './AgentWorldSurface';
import { WorldGraphContext, type GraphChrome } from './worldGraph';

beforeEach(() => sessionStorage.clear());

const graph = (showView: GraphChrome['showView']): GraphChrome => ({
    site: { status: 'ready' }, act: vi.fn(), search: vi.fn(), commits: [], sites: [], root: 'r1', sitesLabel: 'Sites', viewsLabel: 'Views',
    diagnostics: null, historyMessage: undefined, plan: undefined, selectRoot: vi.fn(), hasChanges: false, flat: false, setFlat: vi.fn(), showView, noWebgl: false,
    colourBy: vi.fn(() => true), heightBy: vi.fn(() => true), ask: vi.fn(() => true), reviewMarks: [], reviewCrew: null, pinpoint: undefined,
});

function Stage({ left, showView = vi.fn(() => true) }: { left: number; showView?: GraphChrome['showView'] }) {
    const shell = useContext(WorldGraphContext);
    useEffect(() => {
        shell?.publish(graph(showView));
        shell?.publishScene({ crumbs: [{ depth: 0, name: 'City' }], climb: vi.fn(), diagram: null, showDiagram: () => false, code: false, notInView: left });
    }, [left]); // eslint-disable-line react-hooks/exhaustive-deps
    return null;
}

it('regression: the chip shows the count the stage publishes, with no number from the host, and opens the List', () => {
    const showView = vi.fn(() => true);
    render(<AgentWorldSurface stage={<Stage left={7} showView={showView} />} />);
    const chip = screen.getByTestId('agent-world-not-in-view');
    expect(chip.textContent).toBe('+7 not in this view');
    fireEvent.click(chip);
    expect(showView).toHaveBeenCalledWith('list');
});

it('regression: a view that shows every mark has no chip', () => {
    render(<AgentWorldSurface stage={<Stage left={0} />} />);
    expect(screen.queryByTestId('agent-world-not-in-view')).toBeNull();
});

it('regression: an approval is answered with Allow or Not now', async () => {
    const onAnswer = vi.fn().mockResolvedValue(undefined);
    const state: WorldActivityState = {
        agents: [{ id: 'chat:1', role: 'chat:1', name: 'One', source: 'chat', state: 'idle', lead: false, executive: false, runs: 0, tokens: 0, spentMc: 0, actions: 0 }],
        asks: [{ id: 'a', agentId: 'chat:1', kind: 'approval', question: 'Run the script?', ts: 1, options: [] }],
    };
    render(<AgentWorldSurface worldState={state} onAnswer={onAnswer} stage={<div />} />);
    const card = within(screen.getByRole('article', { name: 'Run the script?' }));
    expect(card.getByRole('button', { name: 'Allow' })).toBeTruthy();
    expect(card.queryByRole('button', { name: 'Approve' })).toBeNull();
    expect(card.queryByRole('button', { name: 'Deny' })).toBeNull();
    fireEvent.click(card.getByRole('button', { name: 'Not now' }));
    await waitFor(() => expect(onAnswer).toHaveBeenCalledExactlyOnceWith({ askId: 'a', approved: false }));
});
