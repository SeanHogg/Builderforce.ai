// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { AgentWorldSurface } from './AgentWorldSurface';

it('regression: a live chat keeps its host action alongside its focus and visibility controls', () => {
    const open = vi.fn();
    const worldState = { asks: [], agents: [{ id: 'chat:7', role: 'assistant', name: 'Session seven', source: 'chat' as const,
        lead: false, executive: false, state: 'idle' as const, runs: 0, tokens: 0, spentMc: 0, actions: 0 }] };
    render(<AgentWorldSurface worldState={worldState} tabPanels={{ chats: <button onClick={open}>Open Chat</button> }} />);
    fireEvent.click(screen.getByTestId('agent-world-tab-chats'));
    fireEvent.click(screen.getByRole('button', { name: 'Open Chat' }));
    expect(open).toHaveBeenCalledOnce();
    expect(screen.getByRole('button', { name: 'Focus chat Session seven' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Hide chat agents Session seven' })).toBeTruthy();
    fireEvent.click(screen.getByTestId('agent-world-replay-commit'));
    expect(screen.queryByRole('button', { name: 'Open Chat' })).toBeNull();
});
