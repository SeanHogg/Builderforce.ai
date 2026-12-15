// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AgentWorldSurface, focusFromViewSpec } from './AgentWorldSurface';

afterEach(() => {
    sessionStorage.clear();
});

describe('AgentWorldSurface', () => {
    it('opens the left drawer on Needs you, Chats, Agents, Selected, Reviews, Changes, Places and the place tabs', () => {
        render(<AgentWorldSurface stage={<div data-testid="stage" />} />);
        for (const id of ['needsYou', 'chats', 'agents', 'selected', 'reviews', 'changes', 'places']) {
            expect(screen.getByTestId(`agent-world-tab-${id}`)).toBeTruthy();
        }
        expect(screen.getByTestId('stage')).toBeTruthy();
        expect(screen.getByTestId('agent-world-header').textContent).not.toMatch(/Running|Publish/);
        fireEvent.click(screen.getByTestId('agent-world-tab-places'));
        expect(screen.getByTestId('stage')).toBeTruthy();
        expect(screen.getByTestId('agent-world-place-room').textContent).toBe('Room design');
        expect(screen.getByTestId('agent-world-place-app').textContent).toBe('App');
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
        fireEvent.click(screen.getByTestId('agent-world-replay-commit'));
        expect(onReplay).toHaveBeenCalledWith({ mode: 'commit', commit: '' });
        expect(screen.getByLabelText('Commit')).toBeTruthy();
    });

    it('regression: follows a new replay selection from the host without retaining old commit fields', () => {
        const view = render(<AgentWorldSurface replay={{ mode: 'commit', commit: 'old' }} />);
        expect(screen.getByLabelText('Commit')).toHaveProperty('value', 'old');
        view.rerender(<AgentWorldSurface replay={{ mode: 'range', from: 'a', to: 'b' }} />);
        expect(screen.getByLabelText('From')).toHaveProperty('value', 'a');
        expect(screen.getByLabelText('To')).toHaveProperty('value', 'b');
        view.rerender(<AgentWorldSurface replay={{ mode: 'commit', commit: 'new' }} />);
        expect(screen.getByLabelText('Commit')).toHaveProperty('value', 'new');
    });

    it('switches to Selected when an object is chosen, and to a place tab when that place opens', () => {
        const onPlace = vi.fn();
        render(<AgentWorldSurface selected={{ id: 'door', title: 'Door' }} places={[{ id: 'tests', title: 'Tests' }]} onPlace={onPlace} />);
        expect(screen.getByTestId('agent-world-tab-selected').getAttribute('aria-selected')).toBe('true');
        expect(screen.getByTestId('agent-world-drawer').getAttribute('data-wide')).toBe('true');
        fireEvent.click(screen.getByTestId('agent-world-tab-places'));
        fireEvent.click(screen.getByRole('button', { name: 'Tests' }));
        expect(onPlace).toHaveBeenCalledWith('tests');
        expect(screen.getByTestId('agent-world-place-tests').getAttribute('aria-selected')).toBe('true');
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
        expect(toggle.getAttribute('aria-pressed')).toBe('true');
        expect(container.querySelector('[data-stage]')).toBe(stage);
    });

});
