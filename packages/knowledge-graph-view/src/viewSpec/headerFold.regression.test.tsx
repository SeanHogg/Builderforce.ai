// @vitest-environment jsdom
/** regression: on a phone the header is the design's (logo, project, Search, New, what needs you, Brain), and what it has no room for stands in the project menu. */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { act, fireEvent, render, renderHook, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { baseDeclarations, mediaDeclarations } from '../testCss';
import { AgentWorldSurface } from './AgentWorldSurface';
import { AGENT_WORLD_COPY_EN as copy } from './agentWorldCopy';
import { useHeaderFold } from './headerFold';
import { worldCrumbs } from './WorldHeaderPlace';

const css = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'worldHeader.css'), 'utf8');
const PHONE = '@container aw-header (max-width:690px)';

// jsdom lays nothing out, so the window answers for the header's width.
beforeEach(() => vi.stubGlobal('matchMedia', (media: string) => ({ media, matches: media.includes('690px'), addEventListener: () => {}, removeEventListener: () => {} })));
afterEach(() => { vi.unstubAllGlobals(); sessionStorage.clear(); });

const share = vi.fn();
const onLibrary = vi.fn();
const show = () => render(<AgentWorldSurface logo={<i>mark</i>} siteName="Shop" asks={[{ id: 'a', title: 'A' }]} brain={{ toggle: () => {} }} onLibrary={onLibrary}
    controls={<><span data-header-part="saved">Saved</span><span data-header-part="people"><button type="button">2 people</button></span></>}
    session={{ name: 'Landing page', details: <p>Rename it here</p>, share: <span data-header-part="share"><button type="button" onClick={share}>Share</button></span> }} />);
const openProject = () => {
    const menu = screen.getByTestId('agent-world-project') as HTMLDetailsElement;
    act(() => { menu.open = true; menu.dispatchEvent(new Event('toggle')); });
    return menu;
};

describe('regression: the header on a phone', () => {
    it.each([[692, false], [690, true]] as const)('regression: at %i px folded is %s', (width, folded) => {
        const row = { current: document.createElement('div') };
        row.current.getBoundingClientRect = () => new DOMRect(0, 0, width, 48);
        const { result } = renderHook(() => useHeaderFold(row));
        expect(result.current !== null).toBe(folded);
    });

    it('regression: holds the logo, the project by name, Search, New, what needs you and Brain, and there is no •••', () => {
        show();
        const row = screen.getByTestId('agent-world-header');
        const parts = [...row.querySelectorAll('[data-header-part]')].map(part => part.getAttribute('data-header-part'));
        expect(parts.filter(part => part !== 'share')).toEqual(['logo', 'project', 'search', 'new', 'needs', 'brain']);
        expect(within(row).getByText('Shop').classList.contains('lbl')).toBe(true);
        expect(css).not.toMatch(/\.lbl \{[^}]*clip-path/);
        expect(css).not.toContain('aw-header__more');
        expect(mediaDeclarations(css, '@container aw-header (max-width:784px)', '.aw-header__share')).toContain('display:none');
        expect(mediaDeclarations(css, '@container aw-header (max-width:784px)', '.aw-header__label')).toContain('display:none');
        expect(mediaDeclarations(css, PHONE, '.aw-header__phone')).toContain('display:inline-flex');
        expect(baseDeclarations(css, '.aw-header__phone')).toContain('display:none');
    });

    it('regression: where you are, saved and people stand in the project menu, as the same elements each time it opens', () => {
        show();
        expect(screen.queryByText('Saved')).toBeNull();
        const menu = openProject();
        const people = within(menu).getByRole('button', { name: '2 people' });
        expect(within(menu).getByText('Saved')).toBeTruthy();
        expect(within(menu).getByRole('button', { name: 'World' })).toBeTruthy();
        fireEvent.click(people);
        expect(menu.open).toBe(true);
        act(() => { menu.open = false; menu.dispatchEvent(new Event('toggle')); });
        expect(within(openProject()).getByRole('button', { name: '2 people' })).toBe(people);
    });

    it('regression: the session in that menu opens its details, and the menu closes for them', () => {
        show();
        const menu = openProject();
        const session = menu.querySelector<HTMLElement>('[data-crumb="session"]')!;
        expect(session.title).toBe(copy.sessionDetails);
        fireEvent.click(session);
        expect(menu.open).toBe(false);
        expect(screen.getByText('Rename it here')).toBeTruthy();
    });

    it('regression: New and Share are the library\'s own, and Search is the World\'s', () => {
        show();
        fireEvent.click(screen.getByTestId('agent-world-header-new'));
        expect(onLibrary).toHaveBeenLastCalledWith('new');
        fireEvent.click(within(openProject()).getByTestId('agent-world-library-share'));
        expect(onLibrary).toHaveBeenLastCalledWith('share');
        fireEvent.click(screen.getByTestId('agent-world-header-search'));
        expect(screen.getByRole('searchbox')).toBe(document.activeElement);
    });
});

describe('regression: the town in the location', () => {
    const at = { copy, onWorld: () => {}, opened: undefined };
    it('regression: on a board and off one it is World, the town, then the place flown to, and the town flies back', () => {
        const climb = vi.fn();
        const trail = [{ depth: 0, name: 'World' }, { depth: 1, name: 'Make' }, { depth: 2, name: 'Studio' }];
        const crumbs = worldCrumbs({ ...at, trail, climb, session: { name: 'Landing page' } });
        expect(crumbs.map(({ name }) => name)).toEqual(['World', 'Make', 'Studio']);
        crumbs[1]!.go!();
        expect(climb).toHaveBeenCalledWith(1);
        expect(worldCrumbs({ ...at, trail: trail.slice(0, 2), climb, session: { name: 'Landing page' } }).map(({ name }) => name)).toEqual(['World', 'Make']);
        expect(worldCrumbs({ ...at, trail, climb, session: undefined }).map(({ name }) => name)).toEqual(['World', 'Make', 'Studio']);
        expect(worldCrumbs({ ...at, trail: [], climb, session: undefined }).map(({ name }) => name)).toEqual(['World']);
    });

    it('regression: in a session with no town it is World and the session\'s name', () => {
        expect(worldCrumbs({ ...at, trail: [], climb: vi.fn(), session: { name: 'Landing page' } }).map(({ name }) => name)).toEqual(['World', 'Landing page']);
    });
});
