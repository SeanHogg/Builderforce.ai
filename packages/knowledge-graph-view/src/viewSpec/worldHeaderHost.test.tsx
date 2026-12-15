// @vitest-environment jsdom
/** One header per host: the shell's own row where the host has none (the VS Code webview), only its tools where the host has one (the web Canvas). And a host's opened object fills the Selected tab. */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AgentWorldSurface } from './AgentWorldSurface';
import { AGENT_WORLD_COPY_EN as copy } from './agentWorldCopy';

const css = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'agentWorldSurface.css'), 'utf8');
/** The declarations of the one rule whose selector is exactly `selector`. */
const rule = (selector: string) => {
    const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`(?:^|\\n|\\})\\s*${escaped}\\s*\\{([^}]*)\\}`).exec(css)?.[1] ?? '';
};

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

describe('regression: one header on the web Canvas', () => {
    it('regression: a host with no page header (the VS Code webview passes no header) keeps the shell header row with its tools', () => {
        render(<AgentWorldSurface />);
        const row = screen.getByTestId('agent-world-header');
        expect(within(row).getByTestId('agent-world-project')).toBeTruthy();
        expect(within(row).getByTestId('agent-world-stages')).toBeTruthy();
        expect(within(row).getByRole('searchbox')).toBeTruthy();
        expect(within(row).getByTestId('agent-world-pinpoint')).toBeTruthy();
        expect(within(row).getByTestId('agent-world-more')).toBeTruthy();
        expect(screen.queryByTestId('agent-world-header-tools')).toBeNull();
    });

    it('regression: a host with its own page header gets no shell header row, and Search, Pinpoint and More in its header instead', () => {
        const tools = hostHeader();
        render(<AgentWorldSurface header={{ tools }} />);
        expect(screen.queryByTestId('agent-world-header')).toBeNull();
        expect(screen.queryByTestId('agent-world-stages')).toBeNull();
        expect(screen.queryByTestId('agent-world-project')).toBeNull();
        const group = within(tools).getByTestId('agent-world-header-tools');
        expect(group.getAttribute('aria-label')).toBe(copy.headerTools);
        expect(within(group).getByRole('searchbox')).toBeTruthy();
        expect(within(group).getByTestId('agent-world-pinpoint')).toBeTruthy();
        expect(within(group).getByTestId('agent-world-more')).toBeTruthy();
        // Nothing of the header is left inside the shell itself.
        expect(within(screen.getByTestId('agent-world-surface')).queryByRole('searchbox')).toBeNull();
    });

    it('regression: the More menu still works from the host header, and a What\'s where `pop:more` target finds it there', () => {
        const tools = hostHeader();
        render(<AgentWorldSurface header={{ tools }} consolidation={[{ section: 'A', was: 'Old', name: 'Chrome', now: 'One shell', go: 'pop:more', note: '' }]} />);
        const more = within(tools).getByTestId('agent-world-more') as HTMLDetailsElement;
        act(() => { more.open = true; more.dispatchEvent(new Event('toggle')); });
        fireEvent.click(within(more).getByTestId('agent-world-more-whatsWhere'));
        expect(more.hasAttribute('open')).toBe(false);
        fireEvent.click(screen.getByRole('button', { name: 'One shell' }));
        expect(more.open).toBe(true);
    });

    it('regression: Pinpoint in the host header still runs the host picker', () => {
        const tools = hostHeader();
        const onPinpoint = vi.fn();
        render(<AgentWorldSurface header={{ tools }} onPinpoint={onPinpoint} />);
        fireEvent.click(within(tools).getByTestId('agent-world-pinpoint'));
        expect(onPinpoint).toHaveBeenCalledTimes(1);
    });

    it('regression: a host header whose mount is not attached yet draws neither the row nor the tools', () => {
        render(<AgentWorldSurface header={{ tools: null }} />);
        expect(screen.queryByTestId('agent-world-header')).toBeNull();
        expect(screen.queryByTestId('agent-world-header-tools')).toBeNull();
    });
});

describe("regression: a host's opened app fills the Selected panel", () => {
    it('regression: the object panel is the tab body on its own, with no Agent / Object / Events strip above it', () => {
        render(<AgentWorldSurface initialTab="selected" widePanel
            objectPanel={<div className="aw-object-slot" data-testid="slot"><iframe title="app" data-testid="app-frame" /></div>} />);
        expect(screen.queryByTestId('agent-world-sub-agent')).toBeNull();
        expect(screen.queryByTestId('agent-world-sub-events')).toBeNull();
        const host = screen.getByTestId('agent-world-object-host');
        // One unbroken chain: drawer panel > host wrapper > slot > the page (no block wrapper to collapse its height).
        expect(host.parentElement?.classList.contains('aw-drawer__panel')).toBe(true);
        expect(host.classList.contains('aw-selected--host')).toBe(true);
        expect(screen.getByTestId('slot').parentElement).toBe(host);
        expect(screen.getByTestId('app-frame').parentElement).toBe(screen.getByTestId('slot'));
        expect(screen.getByTestId('agent-world-drawer').getAttribute('data-wide')).toBe('true');
    });

    it('regression: every box from the drawer panel to the page is a flex column that grows, so the slot has the panel height', () => {
        expect(rule('.aw-drawer__panel:has(> .aw-selected--host)')).toMatch(/display:\s*flex/);
        expect(rule('.aw-drawer__panel:has(> .aw-selected--host)')).toMatch(/flex-direction:\s*column/);
        expect(rule('.aw-selected--host')).toMatch(/display:\s*flex/);
        expect(rule('.aw-selected--host')).toMatch(/flex:\s*1 1 auto/);
        expect(rule('.aw-selected--host')).toMatch(/min-height:\s*0/);
        expect(rule('.aw-object-slot')).toMatch(/flex:\s*1/);
        expect(rule('.aw-selected--host > *, .aw-object-slot > *')).toMatch(/flex:\s*1 1 auto/);
    });

    it('regression: without an object panel, Selected keeps its sub-tabs, styled as a tab strip', () => {
        render(<AgentWorldSurface initialTab="selected" />);
        expect(screen.getByTestId('agent-world-sub-agent')).toBeTruthy();
        expect(screen.queryByTestId('agent-world-object-host')).toBeNull();
        expect(rule('.aw-subseg .ds-tab[aria-selected=true]')).toMatch(/background/);
    });
});
