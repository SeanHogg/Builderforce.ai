// @vitest-environment jsdom
/** WP-K: the object panel to the mockup (3403-3433), the drawer's resizable edge, and the project menu's Sites under a host header. */
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { useContext, useEffect } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AgentWorldSurface } from './AgentWorldSurface';
import { AGENT_WORLD_COPY_EN as copy } from './agentWorldCopy';
import type { ObjectViewModel } from './agentWorldTypes';
import { clampDrawerWidth, readDrawerWidths } from './LeftDrawer';
import { ObjectPanel, objectRunState } from './ObjectPanel';
import { WorldGraphContext, type GraphChrome } from './worldGraph';
import { WorldProjectSitesContext, type WorldProjectSites } from './worldProjectSites';

const mounts: HTMLElement[] = [];
afterEach(() => { sessionStorage.clear(); mounts.splice(0).forEach(node => node.remove()); });

const view = (extra: Partial<ObjectViewModel> = {}): ObjectViewModel => ({
    title: 'shop-site', kind: 'Website', url: 'https://shop.example', updated: 'updated 2 min ago', running: true, body: <p>site</p>,
    onClose: vi.fn(), onRun: vi.fn(), onStop: vi.fn(), onPublish: vi.fn(), onSelectToEdit: vi.fn(), ...extra,
});

describe('regression: the object panel matches the mockup', () => {
    it('regression: the header carries the title with its kind tag, Stop, Publish, Full screen and the X', () => {
        const v = view();
        render(<ObjectPanel copy={copy} view={v} />);
        const head = screen.getByTestId('agent-world-object').querySelector('.aw-ohead') as HTMLElement;
        expect(within(head).getByText('shop-site')).toBeTruthy();
        expect(within(head).getByTestId('agent-world-object-kind').textContent).toBe('Website');
        expect(within(head).getByTestId('agent-world-object-run').textContent).toBe(copy.stop);
        expect(within(head).getByTestId('agent-world-object-fullscreen')).toBeTruthy();
        fireEvent.click(within(head).getByRole('button', { name: copy.publish }));
        expect(v.onPublish).toHaveBeenCalledTimes(1);
        fireEvent.click(within(head).getByRole('button', { name: copy.close }));
        expect(v.onClose).toHaveBeenCalledTimes(1);
    });

    it('regression: the address says Live, Starting, Stopped or Saved, with a hollow dot while not live', () => {
        const { rerender } = render(<ObjectPanel copy={copy} view={view()} />);
        const address = () => screen.getByTestId('agent-world-object-address');
        expect(address().getAttribute('data-state')).toBe('live');
        expect(within(address()).getByText(copy.live)).toBeTruthy();
        expect(within(address()).getByText('updated 2 min ago')).toBeTruthy();
        expect(address().querySelector('.aw-addr-dot')?.hasAttribute('data-hollow')).toBe(false);
        rerender(<ObjectPanel copy={copy} view={view({ running: false, starting: true })} />);
        expect(within(address()).getByText(copy.addressStarting)).toBeTruthy();
        expect(address().querySelector('.aw-addr-dot')?.hasAttribute('data-hollow')).toBe(true);
        rerender(<ObjectPanel copy={copy} view={view({ running: false })} />);
        expect(within(address()).getByText(copy.addressStopped)).toBeTruthy();
        expect(objectRunState({ running: false })).toBe('saved');
        expect(objectRunState({ running: false, runnable: true })).toBe('stopped');
    });

    it('regression: a runnable object that is not running is veiled ("Not running · Press Play"); a saved one is not', () => {
        const { rerender } = render(<ObjectPanel copy={copy} view={view({ running: false })} />);
        const veil = screen.getByTestId('agent-world-object-veil');
        expect(veil.textContent).toContain(copy.notRunning);
        expect(veil.textContent).toContain(copy.notRunningHint);
        rerender(<ObjectPanel copy={copy} view={view({ running: false, starting: true })} />);
        expect(screen.getByTestId('agent-world-object-veil').textContent).toBe(copy.startingVeil);
        expect((screen.getByTestId('agent-world-object-run') as HTMLButtonElement).disabled).toBe(true);
        rerender(<ObjectPanel copy={copy} view={view({ running: true })} />);
        expect(screen.queryByTestId('agent-world-object-veil')).toBeNull();
        rerender(<ObjectPanel copy={copy} view={{ title: 'Notes', running: false, body: <p>doc</p>, onClose: vi.fn() }} />);
        expect(screen.queryByTestId('agent-world-object-veil')).toBeNull();
        expect(screen.queryByTestId('agent-world-object-run')).toBeNull();
        expect(screen.getByTestId('agent-world-object-address').getAttribute('data-state')).toBe('saved');
        // Only what the host can run is drawn: a document with no handlers has no Publish, Select to edit or foot tabs.
        expect(screen.queryByRole('button', { name: copy.publish })).toBeNull();
        expect(screen.queryByRole('button', { name: copy.selectToEdit })).toBeNull();
        expect(screen.queryByRole('button', { name: copy.terminal })).toBeNull();
        expect(screen.getByTestId('agent-world-object-note')).toBeTruthy();
    });

    it('regression: Select to edit shows the chip with the picked element and Open in the Editor', () => {
        const onOpenInEditor = vi.fn();
        const v = view({ selection: 'h1', onOpenInEditor });
        render(<ObjectPanel copy={copy} view={v} />);
        expect(screen.queryByTestId('agent-world-object-selchip')).toBeNull();
        fireEvent.click(screen.getByRole('button', { name: copy.selectToEdit }));
        expect(v.onSelectToEdit).toHaveBeenCalledWith(true);
        const chip = screen.getByTestId('agent-world-object-selchip');
        expect(chip.textContent).toContain(`h1 · ${copy.selectChip}`);
        fireEvent.click(within(chip).getByRole('button', { name: copy.openInEditor }));
        expect(onOpenInEditor).toHaveBeenCalledTimes(1);
    });

    it('regression: the foot has Problems (n), Terminal and the note that the world stays live behind the panel', () => {
        render(<ObjectPanel copy={copy} view={view({ problems: <p>one</p>, problemCount: 1, terminal: <pre>$ npm run dev</pre> })} />);
        expect(screen.getByRole('button', { name: 'Problems (1)' })).toBeTruthy();
        expect(screen.getByTestId('agent-world-object-note').textContent).toBe(copy.objectNote);
        fireEvent.click(screen.getByRole('button', { name: copy.terminal }));
        expect(screen.getByText('$ npm run dev')).toBeTruthy();
    });
});

describe('regression: the drawer edge resizes the panel', () => {
    it('regression: an object panel keeps 380px and leaves 120px of world; a tab panel keeps 200px and the strip', () => {
        expect(clampDrawerWidth(100, 1400, true)).toBe(380);
        expect(clampDrawerWidth(1350, 1400, true)).toBe(1280);
        expect(clampDrawerWidth(700, 1400, true)).toBe(700);
        expect(clampDrawerWidth(50, 1400, false)).toBe(200);
        expect(clampDrawerWidth(1399, 1400, false)).toBe(1372);
        expect(clampDrawerWidth(500, 300, true)).toBe(300);
    });

    it('regression: the dragged width is remembered per person and read back; a corrupt value is dropped', () => {
        const local = new Map<string, string>();
        vi.stubGlobal('localStorage', { getItem: (k: string) => local.get(k) ?? null, setItem: (k: string, v: string) => void local.set(k, String(v)), removeItem: (k: string) => void local.delete(k), clear: () => local.clear() });
        try {
            const first = render(<AgentWorldSurface objectView={view()} />);
            fireEvent.keyDown(screen.getByTestId('agent-world-resizer'), { key: 'ArrowRight' });
            const stored = JSON.parse(local.get('bf.agentWorld.drawerWidths') ?? '{}') as { wide?: number };
            expect(typeof stored.wide).toBe('number');
            first.unmount();
            render(<AgentWorldSurface objectView={view()} />);
            expect(screen.getByTestId('agent-world-drawer').style.width).toBe(`${stored.wide}px`);
            local.set('bf.agentWorld.drawerWidths', '{"wide":"wide","regular":-4');
            expect(readDrawerWidths()).toEqual({});
            local.set('bf.agentWorld.drawerWidths', '{"wide":"wide","regular":320}');
            expect(readDrawerWidths()).toEqual({ regular: 320 });
        } finally { vi.unstubAllGlobals(); }
    });

    it('regression: dragging the edge marks the drawer resizing and lets go on pointer up', () => {
        render(<AgentWorldSurface objectView={view()} />);
        const drawer = screen.getByTestId('agent-world-drawer');
        const edge = screen.getByTestId('agent-world-resizer');
        edge.setPointerCapture = vi.fn();
        fireEvent.pointerDown(edge, { pointerId: 1 });
        expect(drawer.hasAttribute('data-resizing')).toBe(true);
        fireEvent.pointerUp(edge, { pointerId: 1 });
        expect(drawer.hasAttribute('data-resizing')).toBe(false);
    });
});

const graph = (extra: Partial<GraphChrome> = {}): GraphChrome => ({
    site: { status: 'ready' }, act: vi.fn(), search: vi.fn(), commits: [], sites: [{ rootId: 'r1', title: 'shop' }, { rootId: 'r2', title: 'docs' }], root: 'r1',
    sitesLabel: 'Sites in this project', viewsLabel: 'Views', diagnostics: null, historyMessage: undefined, plan: undefined, selectRoot: vi.fn(), hasChanges: false,
    flat: false, setFlat: vi.fn(), showView: vi.fn(() => true), noWebgl: false,
    colourBy: vi.fn(() => true), heightBy: vi.fn(() => true), ask: vi.fn(() => true), reviewMarks: [], reviewCrew: null, pinpoint: undefined, ...extra,
});

function FakeStage({ chrome }: { chrome: GraphChrome }) {
    const shell = useContext(WorldGraphContext);
    useEffect(() => { shell?.publish(chrome); }, []); // eslint-disable-line react-hooks/exhaustive-deps
    return null;
}

describe('regression: the project menu\'s Sites reach a host header\'s own picker', () => {
    it('regression: under a host header the shell publishes its sites to the host, and withdraws them on unmount', () => {
        const tools = document.createElement('div');
        mounts.push(tools);
        document.body.appendChild(tools);
        const sink = vi.fn<(sites: WorldProjectSites | null) => void>();
        const chrome = graph();
        const view = render(<WorldProjectSitesContext.Provider value={sink}><AgentWorldSurface header={{ tools }} stage={<FakeStage chrome={chrome} />} /></WorldProjectSitesContext.Provider>);
        const published = sink.mock.calls.map(call => call[0]).filter(Boolean).at(-1)!;
        expect(published.heading).toBe('Sites in this project');
        expect(published.sites.map(site => site.title)).toEqual(['shop', 'docs']);
        expect(published.current).toBe('r1');
        act(() => published.selectRoot('r2'));
        expect(chrome.selectRoot).toHaveBeenCalledWith('r2');
        view.unmount();
        expect(sink).toHaveBeenLastCalledWith(null);
    });

    it('regression: a What\'s where `pop:proj` row goes to the host when the shell draws no project menu (no "not wired" toast)', () => {
        const tools = document.createElement('div');
        mounts.push(tools);
        document.body.appendChild(tools);
        const onGo = vi.fn((target: string) => target === 'pop:proj');
        render(<AgentWorldSurface header={{ tools }} onGo={onGo} consolidation={[{ section: 'A', was: 'Old', name: 'Sites', now: 'The project menu', go: 'pop:proj', note: '' }]} />);
        const more = within(tools).getByTestId('agent-world-more') as HTMLDetailsElement;
        act(() => { more.open = true; more.dispatchEvent(new Event('toggle')); });
        fireEvent.click(within(more).getByTestId('agent-world-more-whatsWhere'));
        fireEvent.click(screen.getByRole('button', { name: 'The project menu' }));
        expect(onGo).toHaveBeenCalledWith('pop:proj');
        expect(screen.getByTestId('agent-world-toast').textContent).toBe('');
    });
});

describe('renaming the open object from its title', () => {
    it('is plain text when the host offers no rename', () => {
        render(<ObjectPanel copy={copy} view={view()} />);
        expect(screen.queryByTestId('agent-world-object-rename')).toBeNull();
    });

    it('keeps a changed, trimmed title on Enter and reverts on Escape or a blank one', () => {
        const onRename = vi.fn();
        render(<ObjectPanel copy={copy} view={view({ onRename })} />);
        fireEvent.click(screen.getByTestId('agent-world-object-rename'));
        const input = () => screen.getByTestId('agent-world-object-rename-input') as HTMLInputElement;
        fireEvent.change(input(), { target: { value: '  Phone line  ' } });
        fireEvent.keyDown(input(), { key: 'Enter' });
        expect(onRename).toHaveBeenCalledWith('Phone line');
        fireEvent.click(screen.getByTestId('agent-world-object-rename'));
        fireEvent.change(input(), { target: { value: 'Other' } });
        fireEvent.keyDown(input(), { key: 'Escape' });
        fireEvent.click(screen.getByTestId('agent-world-object-rename'));
        fireEvent.change(input(), { target: { value: '   ' } });
        fireEvent.blur(input());
        expect(onRename).toHaveBeenCalledTimes(1);
    });

    it('regression: shows a pencil on the title, and keeps the edit once by Save or by clicking outside', () => {
        const onRename = vi.fn();
        render(<ObjectPanel copy={copy} view={view({ onRename })} />);
        expect(screen.getByTestId('agent-world-object-rename').querySelector('.aw-otitle__pencil')).toBeTruthy();
        fireEvent.click(screen.getByTestId('agent-world-object-rename'));
        const input = () => screen.getByTestId('agent-world-object-rename-input') as HTMLInputElement;
        fireEvent.change(input(), { target: { value: ' Saved name ' } });
        fireEvent.mouseDown(screen.getByTestId('agent-world-object-rename-save'));
        fireEvent.click(screen.getByTestId('agent-world-object-rename-save'));
        expect(onRename).toHaveBeenCalledTimes(1);
        expect(onRename).toHaveBeenLastCalledWith('Saved name');
        fireEvent.click(screen.getByTestId('agent-world-object-rename'));
        fireEvent.change(input(), { target: { value: 'Blurred name' } });
        fireEvent.blur(input());
        expect(onRename).toHaveBeenCalledTimes(2);
        expect(onRename).toHaveBeenLastCalledWith('Blurred name');
    });
});
