// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AgentWorldSurface } from './AgentWorldSurface';
import { SHELL_KEYS } from './shellStorage';

afterEach(() => sessionStorage.clear());

/** The World's search opens from More. */
const search = (value: string) => {
    const more = screen.getByTestId('agent-world-more') as HTMLDetailsElement;
    act(() => { more.open = true; more.dispatchEvent(new Event('toggle')); });
    fireEvent.click(within(more).getByTestId('agent-world-more-search'));
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search' }), { target: { value } });
};

describe('there is ONLY the world: no Places menu', () => {
    it('regression: the drawer lists no places, even with places and a host that opens them', () => {
        render(<AgentWorldSurface places={[{ id: 'canvas:app', title: 'App', landmark: 'app' }]} onPlace={vi.fn()} />);
        expect(screen.queryByTestId('agent-world-tab-places')).toBeNull();
        const drawer = within(screen.getByTestId('agent-world-drawer'));
        expect(drawer.queryByRole('button', { name: 'App' })).toBeNull();
        expect(drawer.queryByText('No places')).toBeNull();
    });

    it('regression: a stored Places tab is not restored by a reload (the drawer opens on its initial tab)', () => {
        sessionStorage.setItem(SHELL_KEYS.tab, 'places');
        render(<AgentWorldSurface />);
        expect(screen.getByTestId('agent-world-tab-needsYou').getAttribute('aria-selected')).toBe('true');
        expect(screen.queryByTestId('agent-world-object')).toBeNull();
    });

    it('regression: a world place the host opens in its object panel leaves the drawer on its tab, never an empty place panel', () => {
        const onPlace = vi.fn();
        render(<AgentWorldSurface places={[{ id: 'dock:files', title: 'Files' }]} onPlace={onPlace} />);
        search('Files');
        fireEvent.click(screen.getByRole('button', { name: 'Files' }));
        expect(onPlace).toHaveBeenCalledWith('dock:files');
        expect(screen.queryByTestId('agent-world-object')).toBeNull();
        expect(screen.getByTestId('agent-world-tab-needsYou').getAttribute('aria-selected')).toBe('true');
    });

    it('regression: closing Room design restores a closed drawer', () => {
        render(<AgentWorldSurface initiallyOpen={false} placePanels={{ room: <p>Furniture</p> }} />);
        fireEvent.click(within(screen.getByTestId('agent-world-modes')).getByText('Design'));
        expect(within(screen.getByTestId('agent-world-object')).getByText('Furniture')).toBeTruthy();
        fireEvent.click(screen.getByTestId('agent-world-object-close'));
        expect(screen.getByTestId('agent-world-drawer').getAttribute('data-open')).toBe('false');
    });
});
