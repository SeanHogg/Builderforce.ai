// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { AgentWorldSurface } from './AgentWorldSurface';

it('regression: a live chat keeps its host action alongside its focus and visibility controls', () => {
    const open = vi.fn();
    const worldState = { asks: [], agents: [{ id: 'chat:7', role: 'assistant', name: 'Session seven', source: 'chat' as const,
        lead: false, executive: false, state: 'idle' as const, runs: 0, tokens: 0, spentMc: 0, actions: 0 }] };
    const panels = { chats: <button onClick={open}>Open Chat</button> };
    const view = render(<AgentWorldSurface worldState={worldState} tabPanels={panels} />);
    fireEvent.click(screen.getByTestId('agent-world-tab-chats'));
    fireEvent.click(screen.getByRole('button', { name: 'Open Chat' }));
    expect(open).toHaveBeenCalledOnce();
    expect(screen.getByRole('button', { name: 'Focus chat Session seven' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Hide chat agents Session seven' })).toBeTruthy();
    view.rerender(<AgentWorldSurface worldState={worldState} tabPanels={panels} replay={{ mode: 'commit', commit: 'abc' }} />);
    expect(screen.queryByRole('button', { name: 'Open Chat' })).toBeNull();
});
