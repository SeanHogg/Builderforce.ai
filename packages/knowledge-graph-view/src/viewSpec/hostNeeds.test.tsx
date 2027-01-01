// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { AgentWorldSurface } from './AgentWorldSurface';

it('counts the host\'s own requests with the agents\' asks in Needs you and lists them, in the live world only', () => {
    const worldState = { asks: [{ id: 'a', agentId: 'x', kind: 'approval' as const, question: 'Approve?', ts: 1, options: [] }], agents: [] };
    const panels = { needsYou: <p>Approve the release</p> };
    const view = render(<AgentWorldSurface worldState={worldState} tabPanels={panels} hostNeedsCount={2} initiallyOpen />);
    expect(screen.getByTestId('agent-world-needs-count').textContent).toBe('3');
    expect(screen.getByText('Approve the release')).toBeTruthy();
    view.rerender(<AgentWorldSurface worldState={worldState} tabPanels={panels} hostNeedsCount={2} initiallyOpen replay={{ mode: 'commit', commit: 'abc' }} />);
    expect(screen.queryByTestId('agent-world-needs-count')).toBeNull();
    expect(screen.queryByText('Approve the release')).toBeNull();
});
