// @vitest-environment jsdom
/** One header per host: the shell's own row where the host has none (the VS Code webview), only its location and needs where the host has one (the web Canvas). And Selected keeps its sub-tabs (a host's opened object is the ONE ObjectPanel). */
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { AgentWorldSurface } from './AgentWorldSurface';
import { AGENT_WORLD_COPY_EN as copy } from './agentWorldCopy';

const headerCss = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'worldHeader.css'), 'utf8');
const mounts: HTMLElement[] = [];
afterEach(() => { sessionStorage.clear(); mounts.splice(0).forEach(node => node.remove()); });

/** The page header's mount, as the web Canvas's top bar draws it. */
const hostHeader = () => {
    const tools = document.createElement('div');
    mounts.push(tools);
    tools.setAttribute('data-testid', 'page-header-tools');
    document.body.appendChild(tools);
    return tools;
};

const openMore = () => {
    const more = screen.getByTestId('agent-world-more') as HTMLDetailsElement;
    act(() => { more.open = true; more.dispatchEvent(new Event('toggle')); });
    return more;
};
const openSearch = () => { fireEvent.click(within(openMore()).getByTestId('agent-world-more-search')); };
const partsOf = (root: HTMLElement) => [...root.querySelectorAll('[data-header-part]')].map(part => part.getAttribute('data-header-part'));
const ASKS = [{ id: 'a1', title: 'Approve' }, { id: 'a2', title: 'Answer' }];
const SESSION = { name: 'Landing page', details: <p>Rename it here</p> };
const CONTROLS = <><span data-header-part="saved">Saved</span><button type="button" data-header-part="people">2</button></>;

describe('regression: one header on every host', () => {
    it('regression: the shell\'s own row (the VS Code webview passes no header) holds the design\'s parts and nothing else', () => {
        const toggle = vi.fn();
        render(<AgentWorldSurface asks={ASKS} brain={{ shown: true, toggle }} logo={<i>mark</i>} controls={CONTROLS}
            session={{ ...SESSION, share: <span data-header-part="share"><button type="button">Share</button></span> }} />);
        const row = screen.getByTestId('agent-world-header');
        // In the order they are read and tabbed to, which is the order they are seen in.
        expect(partsOf(row)).toEqual(['logo', 'project', 'location', 'search', 'new', 'saved', 'people', 'needs', 'share', 'brain']);
        expect(headerCss).not.toMatch(/[{;\s]order:/);
        // Every control of the row is inside one of those parts.
        const loose = [...row.querySelectorAll('button, summary, input, select')].filter(el => !el.closest('[data-header-part]'));
        expect(loose).toEqual([]);
        expect(within(row).getByTestId('agent-world-project')).toBeTruthy();
        const brain = within(row).getByRole('button', { name: copy.brain });
        expect(brain.getAttribute('aria-pressed')).toBe('true');
        fireEvent.click(brain);
        expect(toggle).toHaveBeenCalledTimes(1);
        for (const gone of ['agent-world-stages', 'agent-world-header-tools', 'agent-world-more', 'agent-world-views', 'agent-world-pinpoint']) expect(within(row).queryByTestId(gone), gone).toBeNull();
        expect(within(row).queryByRole('searchbox')).toBeNull();
    });

    it('regression: a host with its own page header gets no shell header row: only where you are and what needs you go into its header', () => {
        const tools = hostHeader();
        render(<AgentWorldSurface header={{ tools }} asks={ASKS} session={SESSION} />);
        expect(screen.queryByTestId('agent-world-header')).toBeNull();
        expect(screen.queryByTestId('agent-world-project')).toBeNull();
        expect(partsOf(tools)).toEqual(['location', 'needs']);
        expect(within(tools).getByTestId('agent-world-location').textContent).toBe(`${copy.worldCrumb}Landing page`);
        expect(tools.querySelectorAll('.aw-header__sep svg')).toHaveLength(2);
        expect(within(tools).getByTestId('agent-world-needs').getAttribute('aria-label')).toBe('2 need you');
    });

    it('regression: a page header with a place for each gets Search and what needs you there, and only where you are in the first', () => {
        const [tools, needs, search] = [hostHeader(), hostHeader(), hostHeader()];
        render(<AgentWorldSurface header={{ tools, needs, search }} asks={ASKS} session={SESSION} />);
        expect([tools, search, needs].map(partsOf)).toEqual([['location'], ['search'], ['needs']]);
        fireEvent.click(within(search).getByRole('button', { name: copy.search }));
        expect(screen.getByRole('searchbox')).toBe(document.activeElement);
    });

    it('regression: the logo shows the whole World', () => {
        const onClose = vi.fn();
        render(<AgentWorldSurface logo={<i>mark</i>} objectView={{ title: 'App', running: false, onClose, body: <p>app</p> }} />);
        fireEvent.click(screen.getByTestId('agent-world-logo'));
        expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('regression: Search and Pinpoint stand on the World: closed until More opens them, Esc closes, focus goes into the field', () => {
        render(<AgentWorldSurface header={{ tools: hostHeader() }} />);
        const group = screen.getByTestId('agent-world-view-tools');
        expect(group.getAttribute('aria-label')).toBe(copy.viewControls);
        expect(within(group).queryByRole('searchbox')).toBeNull();
        openSearch();
        const input = within(group).getByRole('searchbox');
        expect(document.activeElement).toBe(input);
        expect(within(group).getByTestId('agent-world-pinpoint')).toBeTruthy();
        fireEvent.change(input, { target: { value: 'room' } });
        fireEvent.keyDown(input, { key: 'Escape' });
        expect(within(group).queryByRole('searchbox')).toBeNull();
        expect(document.activeElement).toBe(screen.getByTestId('agent-world-more').querySelector('summary'));
        openSearch();
        expect((within(group).getByRole('searchbox') as HTMLInputElement).value).toBe('');
    });

    it('regression: the More menu works under a host header, and a What\'s where `pop:more` target finds it', () => {
        render(<AgentWorldSurface header={{ tools: hostHeader() }} consolidation={[{ section: 'A', was: 'Old', name: 'Chrome', now: 'One shell', go: 'pop:more', note: '' }]} />);
        const more = openMore();
        fireEvent.click(within(more).getByTestId('agent-world-more-whatsWhere'));
        expect(more.hasAttribute('open')).toBe(false);
        fireEvent.click(screen.getByRole('button', { name: 'One shell' }));
        expect(more.open).toBe(true);
    });

    it('regression: Pinpoint under a host header still runs the host picker', () => {
        const onPinpoint = vi.fn();
        render(<AgentWorldSurface header={{ tools: hostHeader() }} onPinpoint={onPinpoint} />);
        openSearch();
        fireEvent.click(screen.getByTestId('agent-world-pinpoint'));
        expect(onPinpoint).toHaveBeenCalledTimes(1);
    });

    it('regression: a host header whose mount is not attached yet draws neither the row nor its parts', () => {
        render(<AgentWorldSurface header={{ tools: null }} asks={ASKS} session={SESSION} />);
        expect(screen.queryByTestId('agent-world-header')).toBeNull();
        expect(screen.queryByTestId('agent-world-location')).toBeNull();
        expect(screen.queryByTestId('agent-world-needs')).toBeNull();
    });
});

describe('regression: the location says World, the session, then what is open', () => {
    it('the session opens its details in the left panel, and the same press closes them', () => {
        render(<AgentWorldSurface session={SESSION} />);
        const crumb = within(screen.getByTestId('agent-world-location')).getByRole('button', { name: 'Landing page' });
        expect(crumb.getAttribute('aria-current')).toBe('location');
        fireEvent.click(crumb);
        expect(within(screen.getByTestId('agent-world-drawer')).getByText('Rename it here')).toBeTruthy();
        fireEvent.click(crumb);
        expect(screen.queryByText('Rename it here')).toBeNull();
    });

    it('with nothing that needs you there is no count', () => {
        render(<AgentWorldSurface session={SESSION} />);
        expect(screen.queryByTestId('agent-world-needs')).toBeNull();
    });
});

describe('regression: the town the camera is at is said in the header, once', () => {
    const towns = [{ id: 'make' as const, name: 'Make', hue: 'areaMake' as const, places: [{ id: 'quality', name: 'Quality', icon: 'check' as const, open: () => {} }] }];
    const at = { towns, session: SESSION, spot: { town: 'quality', within: 'make' } };
    const reads = (root: HTMLElement) => within(root).getByTestId('agent-world-location').textContent;

    it('regression: World, the town, the place, in the shell\'s own header and in the page\'s, and not in the HUD', () => {
        const own = render(<AgentWorldSurface {...at} />);
        expect(reads(screen.getByTestId('agent-world-header'))).toBe(`${copy.worldCrumb}MakeQuality`);
        expect(within(screen.getByTestId('agent-world-topbar')).queryByTestId('agent-world-crumbs')).toBeNull();
        own.unmount();
        const tools = hostHeader();
        render(<AgentWorldSurface {...at} header={{ tools }} />);
        expect(reads(tools)).toBe(`${copy.worldCrumb}MakeQuality`);
        expect(tools.querySelectorAll('.aw-header__sep svg')).toHaveLength(3);
        expect(screen.queryByTestId('agent-world-crumbs')).toBeNull();
    });

    it('regression: its names ask the host to go back to the town, and to the whole World', () => {
        const onVisit = vi.fn();
        render(<AgentWorldSurface {...at} onVisit={onVisit} />);
        const press = (name: string) => fireEvent.click(within(screen.getByTestId('agent-world-location')).getByRole('button', { name }));
        press('Make');
        expect(onVisit).toHaveBeenLastCalledWith('make');
        press(copy.worldCrumb);
        expect(onVisit).toHaveBeenLastCalledWith(null);
    });
});

describe('regression: full screen is one of the view controls', () => {
    it('is offered only by a page that has it', () => {
        const toggle = vi.fn();
        const view = render(<AgentWorldSurface stage={<p>stage</p>} fullScreen={{ on: false, toggle }} />);
        fireEvent.click(screen.getByRole('button', { name: copy.fullScreen }));
        expect(toggle).toHaveBeenCalledTimes(1);
        view.rerender(<AgentWorldSurface stage={<p>stage</p>} fullScreen={{ on: true, toggle }} />);
        expect(screen.getByRole('button', { name: copy.exitFullScreen })).toBeTruthy();
        view.rerender(<AgentWorldSurface stage={<p>stage</p>} />);
        expect(screen.queryByRole('button', { name: copy.exitFullScreen })).toBeNull();
    });
});

describe("regression: a host's opened app fills the Selected panel", () => {
    it('regression: without an object panel, Selected keeps its sub-tabs, styled as a tab strip', () => {
        render(<AgentWorldSurface initialTab="selected" />);
        expect(screen.getByTestId('agent-world-sub-agent').closest('.bf-iconbar[role="tablist"]')).toBeTruthy();
        expect(screen.queryByTestId('agent-world-object-host')).toBeNull();
    });
});
