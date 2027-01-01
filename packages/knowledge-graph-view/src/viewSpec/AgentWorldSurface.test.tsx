// @vitest-environment jsdom
import { fireEvent, render, screen, within } from '@testing-library/react';
import { act } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { StageVeil } from './StageVeil';
import { STAGE_SLOW_MS, STAGE_TIMEOUT_MS } from './stageTimings';
import { AgentWorldSurface, focusFromViewSpec } from './AgentWorldSurface';

afterEach(() => {
    vi.useRealTimers();
    sessionStorage.clear();
});

describe('AgentWorldSurface', () => {
    it('regression: opens the left drawer on Needs you, Chats, Agents, Selected, Reviews and Changes, with no Places menu', () => {
        render(<AgentWorldSurface stage={<div data-testid="stage" />} />);
        for (const id of ['needsYou', 'chats', 'agents', 'selected', 'reviews', 'changes']) {
            expect(screen.getByTestId(`agent-world-tab-${id}`)).toBeTruthy();
        }
        expect(screen.queryByTestId('agent-world-tab-places')).toBeNull();
        expect(screen.getByTestId('stage')).toBeTruthy();
        expect(screen.getByTestId('agent-world-header').textContent).not.toMatch(/Running|Publish/);
        // A place opened from the world (Design opens the HQ's Room design) shows only its own tabs: no switcher between places.
        fireEvent.click(within(screen.getByTestId('agent-world-modes')).getByText('Design'));
        expect(screen.getByTestId('stage')).toBeTruthy();
        expect(screen.getByTestId('agent-world-object').textContent).toContain('Room design');
    });

    it('toggles the drawer with [ and remembers the tab', () => {
        const view = render(<AgentWorldSurface />);
        fireEvent.click(screen.getByTestId('agent-world-tab-agents'));
        // fireEvent wraps the dispatch in act(), so the state update is flushed before the assertion.
        fireEvent.keyDown(window, { key: '[' });
        expect(screen.getByTestId('agent-world-surface').getAttribute('data-open')).toBeNull();
        view.unmount();
        render(<AgentWorldSurface />);
        expect(screen.getByTestId('agent-world-tab-agents').getAttribute('aria-selected')).toBe('true');
    });

    it('shows the site sign and the timeline modes', () => {
        const onReplay = vi.fn();
        render(<AgentWorldSurface site={{ status: 'idle' }} onSiteAction={vi.fn()} onReplay={onReplay} />);
        expect(screen.getByTestId('agent-world-site-sign').getAttribute('data-status')).toBe('idle');
        fireEvent.click(screen.getByTestId('agent-world-replay-live'));
        expect(onReplay).toHaveBeenCalledWith({ mode: 'live' });
        expect(screen.getByTestId('agent-world-replay-source').textContent).toBe('Live');
    });

    it('regression: the source button follows a new replay selection from the host', () => {
        const view = render(<AgentWorldSurface replay={{ mode: 'commit', commit: 'old' }} />);
        expect(screen.getByTestId('agent-world-replay-source').textContent).toBe('Commit');
        view.rerender(<AgentWorldSurface replay={{ mode: 'range', from: 'a', to: 'b' }} />);
        expect(screen.getByTestId('agent-world-replay-source').textContent).toBe('Range');
        expect((screen.getByTestId('agent-world-replay-range') as HTMLInputElement).checked).toBe(true);
    });

    it('lists the tabs in the mockup order', () => {
        render(<AgentWorldSurface tabPanels={{ editor: <div /> }} />);
        const ids = screen.getAllByRole('tab').map(tab => tab.getAttribute('data-testid'));
        expect(ids).toEqual(['needsYou', 'chats', 'agents', 'selected', 'editor', 'reviews', 'changes'].map(id => `agent-world-tab-${id}`));
    });

    it('puts the HUD slot in the stage top bar, and what needs you in the header', () => {
        render(<AgentWorldSurface worldState={{ asks: [{ id: 'a', agentId: 'x', kind: 'approval' as const, question: 'Approve?', ts: 1, options: [] }], agents: [] }} />);
        const bar = screen.getByTestId('agent-world-topbar');
        expect(bar.closest('.aw-stage')).toBeTruthy();
        expect(bar.contains(screen.getByTestId('agent-world-hud'))).toBe(true);
        expect(screen.getByTestId('agent-world-header').contains(screen.getByTestId('agent-world-needs'))).toBe(true);
    });

    it('disables play and speed without commits', () => {
        render(<AgentWorldSurface />);
        const timeline = within(screen.getByTestId('agent-world-timeline'));
        expect(timeline.getByRole('button', { name: 'Run' }).getAttribute('aria-disabled')).toBe('true');
        expect(timeline.getByRole('button', { name: '1×' }).getAttribute('aria-disabled')).toBe('true');
    });

    it('switches to Selected when an object is chosen, and to a place tab when that place opens', () => {
        const onPlace = vi.fn();
        render(<AgentWorldSurface selected={{ id: 'door', title: 'Door' }} places={[{ id: 'tests', title: 'Tests' }]} onPlace={onPlace} />);
        expect(screen.getByTestId('agent-world-tab-selected').getAttribute('aria-selected')).toBe('true');
        expect(screen.getByTestId('agent-world-drawer').getAttribute('data-wide')).toBe('true');
        // No Places list: the place is reached from the world, here through its search.
        const more = screen.getByTestId('agent-world-more') as HTMLDetailsElement;
        act(() => { more.open = true; more.dispatchEvent(new Event('toggle')); });
        fireEvent.click(within(more).getByTestId('agent-world-more-search'));
        fireEvent.change(screen.getByRole('searchbox', { name: 'Search' }), { target: { value: 'Tests' } });
        fireEvent.click(screen.getByRole('button', { name: 'Tests' }));
        expect(onPlace).toHaveBeenCalledWith('tests');
        expect(screen.getByTestId('agent-world-object').textContent).toContain('Tests');
    });
});

describe('focusFromViewSpec', () => {
    it('maps chat, agents and replay onto the shell', () => {
        expect(focusFromViewSpec({ chat: { id: '7', watch: true }, agents: { ids: ['bob'], focus: 'ada' }, replay: { mode: 'range', from: 'a', to: 'b' } })).toEqual({
            chats: [{ id: '7', title: '7', watching: true }],
            agents: [{ id: 'ada', title: 'ada' }, { id: 'bob', title: 'bob' }],
            replay: { mode: 'range', from: 'a', to: 'b' },
            initialTab: 'chats',
        });
        expect(focusFromViewSpec(null).initialTab).toBe('needsYou');
    });

    it('regression: a plain agents list drops empty ids', () => {
        const out = focusFromViewSpec({ agents: ['a', '', 'b'] });
        expect(out.agents).toEqual([{ id: 'a', title: 'a' }, { id: 'b', title: 'b' }]);
        expect(out.initialTab).toBe('agents');
    });

    it('regression: agents.focus is placed first, empty ids dropped, and opens the agents tab', () => {
        const out = focusFromViewSpec({ agents: { ids: ['a', ''], focus: 'z' } });
        expect(out.agents).toEqual([{ id: 'z', title: 'z' }, { id: 'a', title: 'a' }]);
        expect(out.initialTab).toBe('agents');
    });

    it('regression: agents.focus already in ids is not duplicated', () => {
        const out = focusFromViewSpec({ agents: { focus: 'a', ids: ['a'] } });
        expect(out.agents).toEqual([{ id: 'a', title: 'a' }]);
    });
    it('regression: the empty workspace has a 3D stage before any agent arrives and Flat reuses that stage', async () => {
        const { container } = render(<AgentWorldSurface />);
        const toggle = await screen.findByRole('button', { name: 'Flat' });
        const stage = container.querySelector('[data-stage]');
        expect(stage).toBeTruthy();
        fireEvent.click(toggle);
        // The button names the view it goes to: in the flat map it offers 3D, so the way back is what a screen reader hears.
        expect(screen.getByRole('button', { name: '3D' })).toBe(toggle);
        expect(screen.queryByRole('button', { name: 'Flat' })).toBeNull();
        expect(container.querySelector('[data-stage]')).toBe(stage);
    });

});

describe('AgentWorldSurface stage never blank', () => {
    it('veils a stage that never publishes, then slows and fails', () => {
        vi.useFakeTimers();
        render(<AgentWorldSurface stage={<div />} />);
        expect(screen.getByTestId('agent-world-veil').getAttribute('data-status')).toBe('loading');
        act(() => { vi.advanceTimersByTime(STAGE_SLOW_MS); });
        expect(screen.getByTestId('agent-world-site-sign').getAttribute('data-status')).toBe('loading');
        act(() => { vi.advanceTimersByTime(STAGE_TIMEOUT_MS - STAGE_SLOW_MS); });
        expect(screen.getByTestId('agent-world-veil').getAttribute('data-status')).toBe('load-failed');
        expect(screen.getByRole('alert')).toBeTruthy();
    });

    it('lets an explicit host site win over the watchdog', () => {
        render(<AgentWorldSurface stage={<div />} site={{ status: 'ready' }} />);
        expect(screen.queryByTestId('agent-world-veil')).toBeNull();
    });

    it('shows no veil without a stage', () => {
        render(<AgentWorldSurface />);
        expect(screen.queryByTestId('agent-world-veil')).toBeNull();
    });

    it('renders nothing for a ready StageVeil', () => {
        const { container } = render(<StageVeil site={{ status: 'ready' }} />);
        expect(container.firstChild).toBeNull();
    });
});

describe('AgentWorldSurface shell parity', () => {
    it('counts asks in a Needs you chip that opens the tab', () => {
        render(<AgentWorldSurface asks={[{ id: 'a', title: 'A' }, { id: 'b', title: 'B' }]} />);
        const chip = screen.getByTestId('agent-world-needs');
        expect(chip.getAttribute('aria-label')).toBe('2 need you');
        expect(chip.textContent).toBe('2Needs you');
        fireEvent.click(screen.getByTestId('agent-world-tab-agents'));
        fireEvent.click(chip);
        expect(screen.getByTestId('agent-world-tab-needsYou').getAttribute('aria-selected')).toBe('true');
    });

    it('hides the chip at zero asks', () => {
        render(<AgentWorldSurface />);
        expect(screen.queryByTestId('agent-world-needs')).toBeNull();
    });

    it('offers Back to live while replaying', () => {
        const onReplay = vi.fn();
        render(<AgentWorldSurface replay={{ mode: 'commit', commit: 'abc' }} onReplay={onReplay} />);
        fireEvent.click(screen.getByText('Back to live'));
        expect(onReplay).toHaveBeenCalledWith({ mode: 'live' });
    });

    it('hides the Editor tab until a host passes its panel', () => {
        const view = render(<AgentWorldSurface />);
        expect(screen.queryByTestId('agent-world-tab-editor')).toBeNull();
        view.unmount();
        render(<AgentWorldSurface tabPanels={{ editor: <div /> }} />);
        expect(screen.getByTestId('agent-world-tab-editor')).toBeTruthy();
    });

    it('renders the methodology strip only when stages are passed', () => {
        const onStage = vi.fn();
        render(<AgentWorldSurface stages={[{ id: 's1', title: 'Plan', current: true }]} onStage={onStage} />);
        const button = screen.getByRole('button', { name: 'Plan' });
        expect(button.getAttribute('aria-current')).toBe('step');
        fireEvent.click(button);
        expect(onStage).toHaveBeenCalledWith('s1');
    });
});

describe('AgentWorldSurface world mode', () => {
    const modes = () => screen.getByTestId('agent-world-modes');

    it('starts in Look and presses the clicked mode', () => {
        render(<AgentWorldSurface />);
        expect(within(modes()).getByText('Look').closest('button')?.getAttribute('aria-pressed')).toBe('true');
        fireEvent.click(within(modes()).getByText('Walk'));
        expect(within(modes()).getByText('Walk').closest('button')?.getAttribute('aria-pressed')).toBe('true');
        expect(screen.getByTestId('agent-world-surface').querySelector('.aw-stage')?.getAttribute('data-mode')).toBe('walk');
        expect(sessionStorage.getItem('bf.agentWorld.mode')).toBe('walk');
    });

    it('Esc in Walk returns to Look; Esc in a field does not', () => {
        render(<AgentWorldSurface />);
        fireEvent.click(within(modes()).getByText('Walk'));
        const more = screen.getByTestId('agent-world-more') as HTMLDetailsElement;
        act(() => { more.open = true; more.dispatchEvent(new Event('toggle')); });
        fireEvent.click(within(more).getByTestId('agent-world-more-search'));
        fireEvent.keyDown(screen.getByRole('searchbox'), { key: 'Escape' });
        expect(within(modes()).getByText('Walk').closest('button')?.getAttribute('aria-pressed')).toBe('true');
        fireEvent.keyDown(window, { key: 'Escape' });
        expect(within(modes()).getByText('Look').closest('button')?.getAttribute('aria-pressed')).toBe('true');
    });

    it('Design opens the HQ\'s Room design', () => {
        render(<AgentWorldSurface />);
        fireEvent.click(within(modes()).getByText('Design'));
        expect(screen.getByTestId('agent-world-object')).toBeTruthy();
        expect(screen.getByTestId('agent-world-object').textContent).toContain('Room design');
    });
});
