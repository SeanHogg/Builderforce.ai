// @vitest-environment jsdom
/** A World with no stage (the web Canvas with no project): the empty lot, a working rail, and the site sign saying what to do first. */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AgentWorldSurface } from './AgentWorldSurface';
import type { SiteSignState } from './agentWorldTypes';
import { AGENT_WORLD_COPY_EN as copy } from './agentWorldCopy';
import { STAGE_TIMEOUT_MS } from './stageTimings';
import { NARROW_VIEWS_QUERY } from './WorldViewsMenu';

const GUIDED: SiteSignState = { status: 'idle', guidance: { title: 'Link a project first', body: 'Then review a folder.' } };

beforeEach(() => vi.useFakeTimers());
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); sessionStorage.clear(); });

describe('regression: guidance on the site sign', () => {
    it('regression: the lot draws, the rail works and the sign says the guidance in place of the status words', async () => {
        vi.useRealTimers();
        const { container } = render(<AgentWorldSurface site={GUIDED} />);
        expect(container.querySelector('.aw-empty-lot')).not.toBeNull();
        await waitFor(() => expect(container.querySelector<HTMLButtonElement>('[data-nav="flat"]')!.hasAttribute('aria-disabled')).toBe(false));
        expect(container.querySelector<HTMLButtonElement>('[data-nav="in"]')!.hasAttribute('aria-disabled')).toBe(false);
        const sign = screen.getByTestId('agent-world-site-sign');
        expect(sign.textContent).toContain('Link a project first');
        expect(sign.textContent).toContain('Then review a folder.');
        expect(sign.textContent).not.toContain(copy.idle);
        expect(sign.hasAttribute('data-guidance')).toBe(true);
        // One live region: the guidance's own status, not a second one round it.
        expect(sign.hasAttribute('aria-live')).toBe(false);
        expect(sign.querySelectorAll('[role="status"]')).toHaveLength(1);
    });

    it('regression: with no stage there is nothing to wait for — never a veil, however long it stands', () => {
        render(<AgentWorldSurface site={GUIDED} />);
        act(() => { vi.advanceTimersByTime(STAGE_TIMEOUT_MS * 2); });
        expect(screen.queryByTestId('agent-world-veil')).toBeNull();
        expect(screen.getByTestId('agent-world-site-sign').dataset.status).toBe('idle');
    });

    it('a site with no guidance keeps its status words', () => {
        render(<AgentWorldSurface site={{ status: 'idle' }} />);
        const sign = screen.getByTestId('agent-world-site-sign');
        expect(sign.textContent).toContain(copy.idle);
        expect(sign.hasAttribute('data-guidance')).toBe(false);
        expect(sign.getAttribute('aria-live')).toBe('polite');
    });
});

describe('regression: guidance on a narrow screen', () => {
    const narrow = (matches: boolean) => vi.stubGlobal('matchMedia', (query: string) => ({ matches: matches && query === NARROW_VIEWS_QUERY, media: query, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
    const drawerOpen = () => screen.getByTestId('agent-world-drawer').getAttribute('data-open');

    it('regression: the drawer starts collapsed so the guidance is seen, and the person can open it', () => {
        narrow(true);
        const view = render(<AgentWorldSurface site={GUIDED} />);
        expect(drawerOpen()).toBe('false');
        fireEvent.click(screen.getByTestId('agent-world-chevron'));
        expect(drawerOpen()).toBe('true');
        view.rerender(<AgentWorldSurface site={{ ...GUIDED }} />);
        expect(drawerOpen()).toBe('true');
    });

    it('regression: a host that asks for an open drawer gets it', () => {
        narrow(true);
        render(<AgentWorldSurface site={GUIDED} initiallyOpen />);
        expect(drawerOpen()).toBe('true');
    });

    it('regression: the drawer still starts open on a wide screen, and on a narrow one with no guidance', () => {
        narrow(false);
        const wide = render(<AgentWorldSurface site={GUIDED} />);
        expect(drawerOpen()).toBe('true');
        wide.unmount();
        narrow(true);
        render(<AgentWorldSurface site={{ status: 'idle' }} />);
        expect(drawerOpen()).toBe('true');
    });
});
