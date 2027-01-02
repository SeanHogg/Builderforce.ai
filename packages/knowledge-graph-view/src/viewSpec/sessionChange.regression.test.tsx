// @vitest-environment jsdom
/** regression: one World goes from session to session, and what was open or asked for in one stayed in the next. */
import { act, cleanup, fireEvent, render, renderHook, screen, within } from '@testing-library/react';
import { useContext, useEffect, type ComponentProps } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { WorkspaceSiteContext, type WorkspaceSiteValue } from '../stage/world/hq/siteContext';
import { AgentWorldSurface } from './AgentWorldSurface';
import type { WorldSessions } from './sessions/worldSessions';
import { useSessionChange } from './useSessionChange';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); sessionStorage.clear(); localStorage.clear(); });

let world: WorkspaceSiteValue | null = null;
function PlacesProbe() {
    world = useContext(WorkspaceSiteContext);
    return null;
}
type Props = ComponentProps<typeof AgentWorldSurface>;
const STAGE = <PlacesProbe />;
const PLACES = [{ id: 'object:shop', title: 'Shop', landmark: 'site' as const }];
const inside = (entered: string | null): WorldSessions => ({ list: [], entered, taken: [], enter: () => {}, setArea: async () => ({ ok: true }) });
const surface = (entered: string | null | undefined, more: Partial<Props> = {}) => (
    <AgentWorldSurface stage={STAGE} places={PLACES} onPlace={() => {}} placePanels={{ tests: <p>the tests</p> }} {...(entered !== undefined && { sessions: inside(entered) })} {...more} />
);
const isOpen = () => screen.getByTestId('agent-world-surface').hasAttribute('data-open');

describe('a change of session', () => {
    it('is told once for each, and not while the list arrives', () => {
        const told = vi.fn();
        const { rerender } = renderHook(({ entered }) => useSessionChange(entered, told), { initialProps: { entered: undefined as string | null | undefined } });
        rerender({ entered: 'a' });
        expect(told).not.toHaveBeenCalled();
        rerender({ entered: 'a' });
        rerender({ entered: null });
        rerender({ entered: 'b' });
        // A list read again keeps the person where they are.
        rerender({ entered: undefined });
        rerender({ entered: 'b' });
        expect(told.mock.calls).toEqual([[null], ['b']]);
    });

    it('regression: another session opens uncovered, without the place that was open in the last one', () => {
        const { rerender } = render(surface('a'));
        act(() => world!.openPlace('tests'));
        expect(screen.getByText('the tests')).toBeTruthy();
        expect(isOpen()).toBe(true);
        rerender(surface('b'));
        expect(screen.queryByText('the tests')).toBeNull();
        expect(isOpen()).toBe(false);
    });

    it('regression: on a phone the next session is uncovered too, on the same World and stage', () => {
        vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('max-width'), media: query, addEventListener: () => {}, removeEventListener: () => {} }));
        let mounts = 0;
        const Stage = () => { useEffect(() => { mounts += 1; }, []); return <canvas data-testid="ground" />; };
        const stage = <><Stage /><PlacesProbe /></>;
        const { rerender } = render(surface('a', { stage }));
        const shell = screen.getByTestId('agent-world-surface'), ground = screen.getByTestId('ground');
        act(() => world!.openPlace('tests'));
        expect(isOpen()).toBe(true);
        rerender(surface('b', { stage }));
        expect(isOpen()).toBe(false);
        expect(screen.getByTestId('agent-world-surface')).toBe(shell);
        expect(screen.getByTestId('ground')).toBe(ground);
        expect(mounts).toBe(1);
    });

    it('regression: a session whose list only now arrived keeps what is open in it', () => {
        const { rerender } = render(surface(undefined));
        act(() => world!.openPlace('tests'));
        rerender(surface('a'));
        expect(screen.getByText('the tests')).toBeTruthy();
        expect(isOpen()).toBe(true);
    });

    it('regression: a run asked for in one session is not started in the next', () => {
        const onRun = vi.fn(), objectView = { title: 'Shop', running: false, onClose: () => {}, body: null, onRun };
        const { rerender } = render(surface('a'));
        act(() => world!.placeAction!('object:shop', 'run'));
        rerender(surface('b', { objectView }));
        expect(onRun).not.toHaveBeenCalled();
    });

    it('regression: the open panel\'s width is said on the canvas it stands in now, and no longer on the last one', () => {
        const element = document.createElement('div');
        const canvas = () => { const at = document.createElement('div'); at.dataset.canvasShell = ''; document.body.append(at); return at; };
        const first = canvas(), second = canvas();
        first.append(element);
        const { rerender, unmount } = render(surface('a', { initiallyOpen: true }), { container: element });
        expect(first.style.getPropertyValue('--aw-panel')).toMatch(/^\d+px$/);
        second.append(element);
        rerender(surface('b', { initiallyOpen: true }));
        expect(first.style.getPropertyValue('--aw-panel')).toBe('');
        expect(second.style.getPropertyValue('--aw-panel')).toMatch(/^\d+px$/);
        unmount();
        first.remove(); second.remove();
    });
});

describe('the mode a session starts in', () => {
    const choose = (name: string) => fireEvent.click(within(screen.getByTestId('agent-world-modes')).getByText(name));
    const pressed = () => screen.getByTestId('agent-world-modes').querySelector('[aria-pressed="true"]')?.textContent;

    it.each(['Design', 'Walk'])('regression: %s chosen in one session is Look in the next', (mode) => {
        const { rerender } = render(surface('a'));
        choose(mode);
        expect(pressed()).toContain(mode);
        rerender(surface('b'));
        expect(pressed()).toContain('Look');
    });

    it('regression: also where the World was away in between, while the same session keeps its mode', () => {
        const first = render(surface('a'));
        choose('Design');
        first.unmount();
        const again = render(surface('a'));
        expect(pressed()).toContain('Design');
        again.unmount();
        render(surface('b'));
        expect(pressed()).toContain('Look');
    });

    it('a list read again changes nothing', () => {
        const { rerender } = render(surface('a'));
        choose('Walk');
        rerender(surface(undefined));
        rerender(surface('a'));
        expect(pressed()).toContain('Walk');
    });
});
