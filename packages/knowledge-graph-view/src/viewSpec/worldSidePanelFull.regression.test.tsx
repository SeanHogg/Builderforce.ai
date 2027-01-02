// @vitest-environment jsdom
/** regression: a place may take the whole width of the World; the width a person dragged is kept for when it does not. */
import { render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { AGENT_WORLD_COPY_EN as copy } from './agentWorldCopy';
import { SHELL_KEYS } from './shellStorage';
import { WorldSidePanel } from './WorldSidePanel';

afterEach(() => localStorage.clear());

const panel = (full: boolean, open = true) => <WorldSidePanel copy={copy} open={open} wide full={full} onToggle={vi.fn()}>page</WorldSidePanel>;
const drawer = () => screen.getByTestId('agent-world-drawer');

it('regression: full has no dragged width and no edge to drag, and beside the World both are back', () => {
    localStorage.setItem(SHELL_KEYS.drawerWidths, JSON.stringify({ wide: 700 }));
    const { rerender } = render(panel(false));
    expect([drawer().style.width, drawer().hasAttribute('data-full'), screen.getByTestId('agent-world-resizer').hidden]).toEqual(['700px', false, false]);
    rerender(panel(true));
    expect([drawer().style.width, drawer().getAttribute('data-full'), screen.getByTestId('agent-world-resizer').hidden]).toEqual(['', 'true', true]);
    rerender(panel(false));
    expect(drawer().style.width).toBe('700px');
});

it('a closed panel is never full', () => {
    render(panel(true, false));
    expect(drawer().hasAttribute('data-full')).toBe(false);
});
