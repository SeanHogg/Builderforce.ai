// @vitest-environment jsdom
/** The regions the mockup draws and the shell lacked: header menus, stages, crumbs, zoom rail, coach, chips, Selected, object mode, full views, timeline. */
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { useContext, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { WorldAgent, WorldActivityState, WorldAsk } from '@builderforce/agent-world/stage';
import { AgentWorldSurface } from './AgentWorldSurface';
import { AGENT_WORLD_COPY_EN as copy } from './agentWorldCopy';
import { ObjectPanel, safeHttpUrl } from './ObjectPanel';
import { WorldCrumbs } from './WorldCrumbs';
import { WorldGraphContext, type GraphChrome, type RigChrome } from './worldGraph';
import { DEFAULT_STAGES, MORE_ITEMS } from './worldMenus';
import { WorldNavRail } from './WorldNavRail';
import { WorldTimeline } from './WorldTimeline';
import { laneColour } from './agentColours';

const openMenu = (testId: string) => {
    const details = screen.getByTestId(testId) as HTMLDetailsElement;
    act(() => { details.open = true; details.dispatchEvent(new Event('toggle')); });
    return within(details);
};
/** The search is not drawn until More (or What's where) opens it over the stage. */
const openSearch = () => { fireEvent.click(openMenu('agent-world-more').getByTestId('agent-world-more-search')); };

// This test environment has no localStorage (Node's own global shadows jsdom's); the coach's once-per-person key needs one.
const local = new Map<string, string>();
beforeEach(() => {
    sessionStorage.clear();
    local.clear();
    vi.stubGlobal('localStorage', { getItem: (k: string) => local.get(k) ?? null, setItem: (k: string, v: string) => void local.set(k, String(v)), removeItem: (k: string) => void local.delete(k), clear: () => local.clear() });
});
afterEach(() => { sessionStorage.clear(); vi.unstubAllGlobals(); });

const graphChrome = (extra: Partial<GraphChrome> = {}): GraphChrome => ({
    site: { status: 'ready' }, act: vi.fn(), search: vi.fn(), commits: [], sites: [{ rootId: 'r1', title: 'shop' }], root: 'r1', sitesLabel: 'Sites in this project',
    viewsLabel: 'Views', diagnostics: null, historyMessage: undefined, plan: undefined, selectRoot: vi.fn(), hasChanges: false,
    flat: false, setFlat: vi.fn(), showView: vi.fn(() => true), noWebgl: false,
    colourBy: vi.fn(() => true), heightBy: vi.fn(() => true), ask: vi.fn(() => true), reviewMarks: [], reviewCrew: null, pinpoint: undefined, ...extra,
});

/** A stage that publishes like the knowledge view does. */
function FakeStage({ graph, rig }: { graph: GraphChrome; rig?: RigChrome }) {
    const shell = useContext(WorldGraphContext);
    useEffect(() => { shell?.publish(graph); if (rig) shell?.publishRig(rig); }, []); // eslint-disable-line react-hooks/exhaustive-deps
    return <div data-testid="fake-stage">{shell?.views && createPortal(<button type="button">List</button>, shell.views)}</div>;
}

describe('header', () => {
    it('closes Views after picking a portalled camera', () => {
        render(<AgentWorldSurface stage={<FakeStage graph={graphChrome()} />} />);
        fireEvent.click(openMenu('agent-world-views').getByText('List'));
        expect(screen.getByTestId('agent-world-views').hasAttribute('open')).toBe(false);
    });

    it('lists the ten More items and opens a full view from one, Close going back', () => {
        render(<AgentWorldSurface />);
        const more = openMenu('agent-world-more');
        for (const item of MORE_ITEMS) expect(more.getByTestId(`agent-world-more-${item.id}`)).toBeTruthy();
        expect(MORE_ITEMS).toHaveLength(10);
        fireEvent.click(more.getByTestId('agent-world-more-connect'));
        expect(screen.getByTestId('agent-world-full-connect')).toBeTruthy();
        fireEvent.click(screen.getByTestId('agent-world-full-back'));
        expect(screen.queryByTestId('agent-world-full-connect')).toBeNull();
    });

    it('says an item is not wired when nothing can run it', () => {
        render(<AgentWorldSurface />);
        fireEvent.click(openMenu('agent-world-more').getByTestId('agent-world-more-theme'));
        expect(screen.getByTestId('agent-world-toast').textContent).toBe('Light / dark is not available here yet.');
    });

    it('has the project, sites and library sections and the Saved footer', () => {
        const onLibrary = vi.fn(), onProject = vi.fn();
        render(<AgentWorldSurface projects={[{ id: 'p1', title: 'builderforce-shop', current: true }]} onProject={onProject} onLibrary={onLibrary} siteName="shop" />);
        const menu = openMenu('agent-world-project');
        expect(menu.getByText('Project')).toBeTruthy();
        expect(menu.getByText('Sites in this project')).toBeTruthy();
        expect(menu.getByText('Library')).toBeTruthy();
        expect(menu.getByText('Saved · changes are kept in the repo')).toBeTruthy();
        fireEvent.click(menu.getByText('builderforce-shop'));
        expect(onProject).toHaveBeenCalledWith('p1');
        fireEvent.click(openMenu('agent-world-project').getByTestId('agent-world-library-share'));
        expect(onLibrary).toHaveBeenCalledWith('share');
    });

    it('regression: draws no stage strip; the five stages are reached from What\'s where, and Idea opens the board', () => {
        expect(DEFAULT_STAGES.map(stage => copy[stage.labelKey])).toEqual(['Idea', 'Make', 'Run', 'Measure', 'Reach']);
        render(<AgentWorldSurface board={<p>The board</p>} consolidation={DEFAULT_STAGES.map(stage => ({ section: 'A', was: 'The stage strip', name: stage.id, now: `Go to ${copy[stage.labelKey]}`, go: `stage:${stage.id}`, note: '' }))} />);
        const header = within(screen.getByTestId('agent-world-header'));
        for (const stage of DEFAULT_STAGES) expect(header.queryByText(copy[stage.labelKey] as string)).toBeNull();
        fireEvent.click(openMenu('agent-world-more').getByTestId('agent-world-more-whatsWhere'));
        fireEvent.click(screen.getByRole('button', { name: 'Go to Idea' }));
        expect(screen.getByText('The board')).toBeTruthy();
    });

    it('Pinpoint explains itself without a host', () => {
        render(<AgentWorldSurface />);
        openSearch();
        fireEvent.click(screen.getByTestId('agent-world-pinpoint'));
        expect(screen.getByTestId('agent-world-toast').textContent).toBe(copy.pinpointToast);
    });
});

describe('HUD', () => {
    it('hides navigation when only the scene is published', () => {
        function SceneOnly() {
            const publish = useContext(WorldGraphContext)?.publishScene;
            useEffect(() => publish?.({ crumbs: [{ depth: 0, name: 'City' }, { depth: 1, name: 'api' }], climb: vi.fn(), diagram: null, showDiagram: vi.fn(() => false), code: false }), [publish]);
            return null;
        }
        render(<AgentWorldSurface stage={<SceneOnly />} hud={{ breadcrumb: 'Previous site' }} />);
        expect(screen.queryByText('Previous site')).toBeNull();
        for (const id of ['crumbs', 'elevator']) expect(screen.queryByTestId('agent-world-' + id)).toBeNull();
        // WP-G: the control column stands before the rig publishes, its camera controls disabled (it never vanishes).
        expect(screen.getByTestId('agent-world-zoomrail').querySelector<HTMLButtonElement>('[data-nav="in"]')!.getAttribute('aria-disabled')).toBe('true');
    });

    it('crumbs: home and each level climb; the last is current; one crumb hides the trail', () => {
        const onCrumb = vi.fn();
        const view = render(<WorldCrumbs copy={copy} crumbs={[{ depth: 0, name: 'City' }, { depth: 1, name: 'api' }, { depth: 2, name: 'routes' }]} onCrumb={onCrumb} />);
        fireEvent.click(screen.getByRole('button', { name: copy.home }));
        fireEvent.click(screen.getByRole('button', { name: 'api' }));
        expect(onCrumb.mock.calls).toEqual([[0], [1]]);
        expect(screen.getByText('routes').getAttribute('aria-current')).toBe('location');
        view.rerender(<WorldCrumbs copy={copy} crumbs={[{ depth: 0, name: 'City' }]} onCrumb={onCrumb} />);
        expect(screen.queryByTestId('agent-world-crumbs')).toBeNull();
    });

    it('zoom rail: each button calls its action', () => {
        const nav = vi.fn(), onFlat = vi.fn(), onHelp = vi.fn();
        render(<WorldNavRail copy={copy} rig={{ nav, heading: 30, depth: 1 }} flat={false} onFlat={onFlat} onHelp={onHelp} />);
        const rail = screen.getByTestId('agent-world-zoomrail');
        for (const action of ['north', 'out', 'in', 'reset']) fireEvent.click(rail.querySelector(`[data-nav="${action}"]`)!);
        expect(nav.mock.calls.map(c => c[0])).toEqual(['north', 'out', 'in', 'reset']);
        fireEvent.click(rail.querySelector('[data-nav="flat"]')!);
        expect(onFlat).toHaveBeenCalledWith(true);
        fireEvent.click(rail.querySelector('[data-nav="help"]')!);
        expect(onHelp).toHaveBeenCalled();
    });

    it('the coach shows once per person when the world draws, and ? shows it again', () => {
        const rig = { nav: vi.fn(), heading: 0, depth: 1 };
        const first = render(<AgentWorldSurface stage={<FakeStage graph={graphChrome()} rig={rig} />} />);
        expect(screen.getByTestId('agent-world-coach')).toBeTruthy();
        fireEvent.click(screen.getByText(copy.coachSkip));
        expect(screen.queryByTestId('agent-world-coach')).toBeNull();
        first.unmount();
        render(<AgentWorldSurface stage={<FakeStage graph={graphChrome()} rig={rig} />} />);
        expect(screen.queryByTestId('agent-world-coach')).toBeNull();
        fireEvent.click(screen.getByTestId('agent-world-zoomrail').querySelector('[data-nav="help"]')!);
        expect(screen.getByTestId('agent-world-coach')).toBeTruthy();
    });

    it('"+N not in this view" opens the List view', () => {
        const graph = graphChrome();
        render(<AgentWorldSurface notInView={3} stage={<FakeStage graph={graph} />} />);
        fireEvent.click(screen.getByTestId('agent-world-not-in-view'));
        expect(graph.showView).toHaveBeenCalledWith('list');
    });

    it('the replay bar offers Open on GitHub only when the host can', () => {
        const onOpenOnGithub = vi.fn();
        render(<AgentWorldSurface replay={{ mode: 'commit', commit: 'abc1234' }} onOpenOnGithub={onOpenOnGithub} />);
        fireEvent.click(screen.getByTestId('agent-world-open-github'));
        expect(onOpenOnGithub).toHaveBeenCalledWith({ mode: 'commit', commit: 'abc1234' });
    });
});

const agent = (id: string, extra: Partial<WorldAgent> = {}): WorldAgent => ({ id, role: id, state: 'idle', lead: false, executive: false, runs: 0, tokens: 0, spentMc: 0, actions: 0, ...extra });
const ask: WorldAsk = { id: 'Approve?', agentId: 'chat:1', kind: 'approval', question: 'Approve?', ts: 1, options: [] };
const world: WorldActivityState = { agents: [agent('chat:1', { name: 'One', source: 'chat' }), agent('chat:3', { name: 'Three', source: 'chat' })], asks: [ask] };

describe('chats', () => {
    it('the focus chip names the chat and clears on × and on Esc', () => {
        render(<AgentWorldSurface worldState={world} initialTab="chats" stage={<div />} />);
        fireEvent.click(screen.getByRole('button', { name: 'Focus chat One' }));
        expect(screen.getByTestId('agent-world-focus').textContent).toContain('Focused on One');
        fireEvent.click(screen.getByRole('button', { name: copy.clearFocus }));
        expect(screen.queryByTestId('agent-world-focus')).toBeNull();
        fireEvent.click(screen.getByRole('button', { name: 'Focus chat One' }));
        fireEvent.keyDown(window, { key: 'Escape' });
        expect(screen.queryByTestId('agent-world-focus')).toBeNull();
    });

    it('a hidden chat is remembered and its ask stays in Needs you, marked', () => {
        const first = render(<AgentWorldSurface worldState={world} initialTab="chats" stage={<div />} />);
        fireEvent.click(screen.getByRole('button', { name: 'Hide chat agents One' }));
        first.unmount();
        render(<AgentWorldSurface worldState={world} initialTab="needsYou" stage={<div />} />);
        expect(screen.getByText(copy.hiddenInWorld)).toBeTruthy();
        fireEvent.click(screen.getByTestId('agent-world-tab-chats'));
        expect(screen.getByRole('button', { name: 'Show chat agents One' })).toBeTruthy();
    });
});

describe('drawer', () => {
    it('returns to a closed drawer and restores its tab when reopened', () => {
        render(<AgentWorldSurface initiallyOpen={false} initialTab="chats" />);
        fireEvent.click(openMenu('agent-world-more').getByTestId('agent-world-more-connect'));
        fireEvent.click(screen.getByTestId('agent-world-full-back'));
        fireEvent.click(screen.getByTestId('agent-world-chevron'));
        expect(screen.getByTestId('agent-world-tab-chats').getAttribute('aria-selected')).toBe('true');
    });

    it('uses one Esc per menu, full view, Walk and focus, then leaves Esc to the stage', () => {
        render(<AgentWorldSurface worldState={world} initialTab="chats" stage={<div />} />);
        fireEvent.click(screen.getByRole('button', { name: 'Focus chat One' }));
        fireEvent.click(screen.getByText(copy.modeWalk));
        fireEvent.click(openMenu('agent-world-more').getByTestId('agent-world-more-connect'));
        openMenu('agent-world-project');
        const escape = () => fireEvent.keyDown(document, { key: 'Escape' });
        expect(escape()).toBe(false);
        expect(screen.getByTestId('agent-world-full-connect')).toBeTruthy();
        expect(escape()).toBe(false);
        expect(screen.queryByTestId('agent-world-full-connect')).toBeNull();
        expect(screen.getByText(copy.modeWalk).closest('button')?.getAttribute('aria-pressed')).toBe('true');
        expect(escape()).toBe(false);
        expect(screen.getByTestId('agent-world-focus')).toBeTruthy();
        expect(escape()).toBe(false);
        expect(screen.queryByTestId('agent-world-focus')).toBeNull();
        expect(escape()).toBe(true);
    });

    it('Selected switches between Agent, Object and Events', () => {
        render(<AgentWorldSurface initialTab="selected" events={['{"type":"agent.joined"}']} />);
        fireEvent.click(screen.getByTestId('agent-world-sub-events'));
        expect(screen.getByTestId('agent-world-events').textContent).toBe('{"type":"agent.joined"}');
        expect(screen.getByText(copy.eventsNote)).toBeTruthy();
        fireEvent.click(screen.getByTestId('agent-world-sub-agent'));
        expect(screen.queryByTestId('agent-world-events')).toBeNull();
    });

    it('shows the Needs you count on its tab', () => {
        render(<AgentWorldSurface asks={[{ id: 'a', title: 'A' }, { id: 'b', title: 'B' }]} />);
        expect(screen.getByTestId('agent-world-needs-count').textContent).toBe('2');
    });

    it("What's where searches the map and goes to a row's place", () => {
        render(<AgentWorldSurface consolidation={[
            { section: 'A', was: 'Visualizer', name: 'Pattern drawer', now: 'Patterns tab', go: 'ptab:patterns', note: '' },
            { section: 'A', was: 'Visualizer', name: 'Old list', now: 'List view', go: null, note: '' },
        ]} />);
        fireEvent.click(openMenu('agent-world-more').getByTestId('agent-world-more-whatsWhere'));
        fireEvent.change(screen.getByTestId('agent-world-whats-search'), { target: { value: 'pattern' } });
        expect(screen.getAllByTestId('agent-world-whats-row')).toHaveLength(1);
        fireEvent.click(screen.getByRole('button', { name: 'Patterns tab' }));
        expect(screen.getByTestId('agent-world-object')).toBeTruthy();
        expect(screen.getByTestId('agent-world-object').textContent).toContain('Patterns');
    });
});

describe('object mode', () => {
    const view = (extra = {}) => ({ title: 'Shop', url: 'https://shop.example', running: false, body: <p>site</p>, onClose: vi.fn(), onRun: vi.fn(), onStop: vi.fn(), ...extra });

    it('has ONE Play that becomes Stop', () => {
        const v = view();
        const r = render(<ObjectPanel copy={copy} view={v} />);
        fireEvent.click(screen.getByTestId('agent-world-object-run'));
        expect(v.onRun).toHaveBeenCalled();
        r.rerender(<ObjectPanel copy={copy} view={{ ...v, running: true }} />);
        expect(screen.getByTestId('agent-world-object-run').textContent).toBe(copy.stop);
    });

    it('only opens http(s) addresses in a new tab', () => {
        expect(safeHttpUrl('javascript:alert(1)')).toBeNull();
        expect(safeHttpUrl('https://shop.example/')).toBe('https://shop.example/');
        render(<ObjectPanel copy={copy} view={view({ url: 'javascript:alert(1)' })} />);
        expect(screen.getByTestId('agent-world-object-newtab').getAttribute('aria-disabled')).toBe('true');
    });

    it('full screen opens over everything and Esc returns to the panel', () => {
        render(<AgentWorldSurface objectView={view()} />);
        fireEvent.click(screen.getByText(copy.modeWalk));
        fireEvent.click(screen.getByTestId('agent-world-object-fullscreen'));
        expect(screen.getByTestId('agent-world-object-full')).toBeTruthy();
        fireEvent.keyDown(window, { key: 'Escape' });
        expect(screen.getByTestId('agent-world-object')).toBeTruthy();
        expect(screen.getByText(copy.modeWalk).closest('button')?.getAttribute('aria-pressed')).toBe('true');
    });
});

describe('timeline', () => {
    const commits = [{ sha: 'abc1234', title: 'One', at: '2026-01-01', refs: [] }, { sha: 'def5678', title: 'Two', at: '2026-01-02', refs: [] }];

    it('redraws lanes for changed data only, even if the host recreates the selection', () => {
        const clearRect = vi.fn();
        const context = { clearRect, setTransform: vi.fn(), fillRect: vi.fn() } as unknown as CanvasRenderingContext2D;
        const getContext = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context);
        try {
            const view = render(<WorldTimeline copy={copy} value={{ mode: 'live' }} onChange={vi.fn()} />);
            clearRect.mockClear();
            view.rerender(<WorldTimeline copy={copy} value={{ mode: 'live' }} onChange={vi.fn()} branch="main" />);
            expect(clearRect).not.toHaveBeenCalled();
            view.rerender(<WorldTimeline copy={copy} value={{ mode: 'live' }} onChange={vi.fn()} activity={[{ agentId: 'a', path: 'a.ts', seq: 1, ts: 0 }]} />);
            expect(clearRect).toHaveBeenCalledTimes(1);
        } finally { getContext.mockRestore(); }
    });

    it('arrow keys move between replay sources', () => {
        render(<WorldTimeline copy={copy} value={{ mode: 'live' }} onChange={vi.fn()} commits={commits} branch="feat/x" />);
        fireEvent.click(screen.getByRole('button', { name: copy.replaySource }));
        expect(screen.getByTestId('agent-world-branch').textContent).toBe('From GitHub · feat/x');
        const options = screen.getAllByRole('option');
        options[0]!.focus();
        fireEvent.keyDown(options[0]!, { key: 'ArrowDown' });
        expect(document.activeElement).toBe(options[1]);
        fireEvent.keyDown(options[1]!, { key: 'End' });
        expect(document.activeElement).toBe(options[2]);
        fireEvent.keyDown(options[2]!, { key: 'Home' });
        expect(document.activeElement).toBe(options[0]);
    });

    it('the source button opens the picker when not live', () => {
        render(<WorldTimeline copy={copy} value={{ mode: 'commit', commit: 'abc1234' }} onChange={vi.fn()} commits={commits} />);
        fireEvent.click(screen.getByTestId('agent-world-replay-source'));
        expect(screen.getByRole('button', { name: copy.replaySource }).getAttribute('aria-expanded')).toBe('true');
        expect(document.activeElement).toBe(screen.getAllByTestId('agent-world-replay-commit')[0]);
        expect(screen.getByTestId('agent-world-clock').textContent).toBe('00:00 / 1440:00');
    });

    it('Back to live cancels the next playback step', () => {
        vi.useFakeTimers();
        try {
            render(<AgentWorldSurface stage={<FakeStage graph={graphChrome({ commits })} />} />);
            fireEvent.click(within(screen.getByTestId('agent-world-timeline')).getByRole('button', { name: copy.run }));
            fireEvent.click(screen.getByText(copy.backToLive));
            act(() => { vi.advanceTimersByTime(1500); });
            expect(screen.getByTestId('agent-world-replay-source').textContent).toBe(copy.live);
        } finally { vi.useRealTimers(); }
    });

    it('shows the workforce budget', () => {
        render(<WorldTimeline copy={copy} value={{ mode: 'live' }} onChange={vi.fn()} budget={{ spent: 1.5, cap: 5, period: 'day' }} />);
        expect(screen.getByTestId('agent-world-budget').textContent).toContain('$1.50 / $5.00 today');
    });
});

describe('timeline marks and scrub', () => {
    const drawn = () => {
        const fillRect = vi.fn();
        const styles: string[] = [];
        const context = { clearRect: vi.fn(), setTransform: vi.fn(), beginPath: vi.fn(), moveTo: vi.fn(), lineTo: vi.fn(), closePath: vi.fn(), fill: vi.fn(),
            fillRect: (...args: number[]) => { fillRect(...args); styles.push(String(context.fillStyle)); }, fillStyle: '', globalAlpha: 1 };
        return { context: context as unknown as CanvasRenderingContext2D, fillRect, styles };
    };
    const files = [{ agentId: 'a', path: 'a.ts', seq: 1, ts: 0 }, { agentId: 'b', path: 'b.ts', seq: 2, ts: 100 }];

    it('draws each lane in its agent\'s colour, the same on every render', () => {
        const { context, styles } = drawn();
        const getContext = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context);
        try {
            render(<WorldTimeline copy={copy} value={{ mode: 'live' }} onChange={vi.fn()} activity={files} />);
            expect(styles).toContain(laneColour('a'));
            expect(styles).toContain(laneColour('b'));
            expect(laneColour('a')).toBe(laneColour('a'));
        } finally { getContext.mockRestore(); }
    });

    it('coalesces pointer and keyboard jumps and cancels pending scrubs on replay change and unmount', () => {
        let flush!: FrameRequestCallback;
        vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => { flush = cb; return 1; });
        const cancel = vi.fn();
        vi.stubGlobal('cancelAnimationFrame', cancel);
        const onScrub = vi.fn();
        const props = { copy, onChange: vi.fn(), onScrub };
        const live = { mode: 'live' } as const;
        const { rerender, unmount } = render(<WorldTimeline {...props} value={live} />);
        const down = () => fireEvent.pointerDown(screen.getByTestId('agent-world-lanes'), { clientX: 5, pointerId: 1 });
        down();
        expect(flush).toBeUndefined();
        rerender(<WorldTimeline {...props} value={live} activity={files} waits={[{ agentId: 'c', ts: 40 }]} reviews={[60]} />);
        down();
        fireEvent.click(screen.getByRole('button', { name: 'c waited for you' }));
        fireEvent.click(screen.getByRole('button', { name: copy.timelineReview }));
        expect(onScrub).not.toHaveBeenCalled();
        act(() => flush(0));
        expect(onScrub).toHaveBeenCalledExactlyOnceWith(60);
        down();
        rerender(<WorldTimeline {...props} value={{ mode: 'live' }} activity={files} />);
        expect(cancel).toHaveBeenCalledTimes(1);
        down();
        unmount();
        expect(cancel).toHaveBeenCalledTimes(2);
    });

    it('the shell rewinds the live world while scrubbed and Back to live returns', () => {
        vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => { cb(0); return 1; });
        vi.stubGlobal('cancelAnimationFrame', vi.fn());
        const then: WorldActivityState = { agents: [], asks: [] };
        const rewind = vi.fn(() => then);
        render(<AgentWorldSurface worldState={{ ...world, files }} rewind={rewind} />);
        fireEvent.pointerDown(screen.getByTestId('agent-world-lanes'), { clientX: 5, pointerId: 1 });
        expect(rewind).toHaveBeenCalledWith(0);
        fireEvent.click(within(screen.getByTestId('agent-world-replaybar')).getByText(copy.backToLive));
        expect(screen.queryByTestId('agent-world-replaybar')).toBeNull();
    });
});

describe('review crew (P7.1)', () => {
    const reviewCrew = { runId: 'r', lanes: [{ phase: 'extract', id: 0, path: 'src/a.ts' }] };

    it('stands a live review run\'s workers in the World, listed on the Agents tab', () => {
        render(<AgentWorldSurface worldState={world} initialTab="agents" stage={<FakeStage graph={graphChrome({ reviewCrew })} />} />);
        expect(screen.getAllByText('Reviewer 1').length).toBeGreaterThan(0);
    });

    it('draws no crew in a replay: the past comes from history alone', () => {
        render(<AgentWorldSurface worldState={world} initialTab="agents" replay={{ mode: 'commit', commit: 'c1' }} stage={<FakeStage graph={graphChrome({ reviewCrew })} />} />);
        expect(screen.queryByText('Reviewer 1')).toBeNull();
    });
});
