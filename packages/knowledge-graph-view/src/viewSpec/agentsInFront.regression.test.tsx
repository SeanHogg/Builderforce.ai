// @vitest-environment jsdom
/** regression: Agents did nothing while something was open in the World's left panel: the tab changed behind it. */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useContext, type ComponentProps } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { WorkspaceSiteContext, type WorkspaceSiteValue } from '../stage/world/hq/siteContext';
import { AGENT_WORLD_COPY_EN as copy } from './agentWorldCopy';
import { AgentWorldSurface } from './AgentWorldSurface';
import { campaignSource } from './interior/interiorFixture';
import { SHELL_KEYS } from './shellStorage';
import { drawnPlace, nextAsk } from './usePanelFront';

afterEach(() => { cleanup(); sessionStorage.clear(); localStorage.clear(); });

let world: WorkspaceSiteValue | null = null;
function PlacesProbe() {
    world = useContext(WorkspaceSiteContext);
    return null;
}
type Props = ComponentProps<typeof AgentWorldSurface>;
const PLACES = [{ id: 'object:mail', title: 'Spring mail', landmark: 'card' as const }];
const surface = (more: Partial<Props> = {}) => <AgentWorldSurface stage={<PlacesProbe />} places={PLACES} onPlace={() => {}} interior={campaignSource()}
    session={{ name: 'Landing page', details: <p>the details</p> }} tabPanels={{ agents: <p>the crew</p> }} placePanels={{ room: <input aria-label="desk name" /> }} {...more} />;
const AGENTS = { tab: 'agents', nonce: 1 } as const;
const shown = (el: HTMLElement | null) => el !== null && el.closest('[hidden]') === null;
const closePanel = () => fireEvent.click(screen.getByTestId('agent-world-close'));

const OPENED: [string, () => void, () => HTMLElement | null, Partial<Props>][] = [
    ['Session details', () => fireEvent.click(document.querySelector('[data-crumb="session"]')!), () => screen.queryByText('the details'), {}],
    ['a World place', () => {}, () => screen.queryByText('the mail'), { objectView: { title: 'Spring mail', running: false, chromeless: true, onClose: () => {}, body: <p>the mail</p> } }],
    ['the inside of an object', () => act(() => world!.interior!.enter('object:mail')), () => screen.queryByTestId('agent-world-inside'), {}],
    ['Design mode', () => act(() => world!.openPlace('room')), () => screen.queryByLabelText('desk name'), {}],
];

describe('regression: Agents comes in front of what is open', () => {
    it.each(OPENED)('regression: over %s, which is back once the panel is closed', (_name, open, body, props) => {
        const { rerender } = render(surface(props));
        open();
        expect(shown(body())).toBe(true);
        rerender(surface({ ...props, focusTab: AGENTS }));
        expect(shown(screen.getByText('the crew'))).toBe(true);
        expect(shown(body())).toBe(false);
        closePanel();
        expect(shown(body())).toBe(true);
    });

    it('regression: unsaved Design work is kept while the agents are in front', () => {
        const { rerender } = render(surface());
        act(() => world!.openPlace('room'));
        const field = screen.getByLabelText<HTMLInputElement>('desk name');
        fireEvent.change(field, { target: { value: 'half typed' } });
        rerender(surface({ focusTab: AGENTS }));
        closePanel();
        expect(screen.getByLabelText('desk name')).toBe(field);
        expect(field.value).toBe('half typed');
    });

    it('regression: the same tab asked for by another owner opens again, and an older request given again does not', () => {
        const first = { tab: 'agents', nonce: nextAsk() } as const, second = { tab: 'agents', nonce: nextAsk() } as const;
        expect(second.nonce).toBeGreaterThan(first.nonce);
        const { rerender } = render(surface({ focusTab: first }));
        closePanel();
        rerender(surface({ focusTab: second }));
        expect(shown(screen.getByText('the crew'))).toBe(true);
        closePanel();
        rerender(surface({ focusTab: first }));
        expect(screen.getByTestId('agent-world-surface').hasAttribute('data-open')).toBe(false);
    });

    it('regression: a tab nobody asked for stays behind what is open, and what is opened next comes in front of the agents', () => {
        const objectView = { title: 'Spring mail', running: false, chromeless: true, onClose: () => {}, body: <p>the mail</p> };
        const { rerender } = render(surface({ objectView }));
        rerender(surface({ objectView, focusTab: { tab: 'changes', nonce: 1, quiet: true } }));
        expect(shown(screen.getByText('the mail'))).toBe(true);
        const focusTab = { tab: 'agents', nonce: 2 } as const;
        rerender(surface({ objectView, focusTab }));
        expect(shown(screen.getByText('the mail'))).toBe(false);
        rerender(surface({ objectView: { ...objectView, title: 'Shop', body: <p>the shop</p> }, focusTab }));
        expect(shown(screen.getByText('the shop'))).toBe(true);
        expect(screen.queryByText('the crew')).toBeNull();
    });

    const MAIL = { title: 'Spring mail', running: false, chromeless: true, onClose: () => {}, body: <p>the mail</p> };

    it('regression: pressing the object that Agents covers brings it back in front', () => {
        const { rerender } = render(surface({ objectView: MAIL }));
        act(() => world!.openPlace('object:mail'));
        rerender(surface({ objectView: MAIL, focusTab: AGENTS }));
        expect(shown(screen.getByText('the crew'))).toBe(true);
        act(() => world!.openPlace('object:mail'));
        expect(shown(screen.getByText('the mail'))).toBe(true);
        expect(screen.queryByText('the crew')).toBeNull();
    });

    it('regression: the ] key shows Selected in front of what is open, not behind it', () => {
        render(surface({ objectView: MAIL }));
        expect(shown(screen.getByText('the mail'))).toBe(true);
        fireEvent.keyDown(document.body, { key: ']' });
        expect(shown(screen.queryByText('the mail'))).toBe(false);
        expect(screen.getByTestId('agent-world-tab-selected').getAttribute('aria-selected')).toBe('true');
    });

    it('regression: a place the knowledge view draws goes on being drawn under Agents, and under a tab that view draws too, so what is typed there is kept', () => {
        expect(drawnPlace('simulate', true, 'agents')).toEqual({ shown: 'simulate', covered: null });
        expect(drawnPlace('simulate', false, 'changes')).toEqual({ shown: 'simulate', covered: null });
        for (const tab of ['selected', 'reviews', 'changes'] as const) expect(drawnPlace('simulate', true, tab)).toEqual({ shown: null, covered: 'simulate' });
    });

    it('regression: an open panel says how wide it is, and a closed one covers nothing', () => {
        sessionStorage.setItem(SHELL_KEYS.tab, 'agents');
        render(surface({ initiallyOpen: true }));
        const shell = screen.getByTestId('agent-world-surface');
        expect(shell.style.getPropertyValue('--aw-panel')).toMatch(/^\d+px$/);
        closePanel();
        expect(screen.getByRole('button', { name: copy.openPanel })).toBeTruthy();
        expect(shell.style.getPropertyValue('--aw-panel')).toBe('');
    });
});
