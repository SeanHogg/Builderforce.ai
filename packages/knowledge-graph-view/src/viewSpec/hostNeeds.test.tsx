// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { AgentWorldSurface } from './AgentWorldSurface';

it('counts the host\'s own requests in Needs you and lists them, in the live world only', () => {
    const worldState = { asks: [], agents: [] };
    const panels = { needsYou: <p>Approve the release</p> };
    const view = render(<AgentWorldSurface worldState={worldState} tabPanels={panels} hostNeedsCount={2} initiallyOpen />);
    expect(screen.getByTestId('agent-world-needs-count').textContent).toBe('2');
    expect(screen.getByText('Approve the release')).toBeTruthy();
    view.rerender(<AgentWorldSurface worldState={worldState} tabPanels={panels} hostNeedsCount={2} initiallyOpen replay={{ mode: 'commit', commit: 'abc' }} />);
    expect(screen.queryByTestId('agent-world-needs-count')).toBeNull();
    expect(screen.queryByText('Approve the release')).toBeNull();
});
