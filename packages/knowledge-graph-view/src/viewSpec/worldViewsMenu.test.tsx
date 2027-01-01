// @vitest-environment jsdom
/** The mockup's Views menu, View crumb and More › Views (M:3500-3508, M:4127): always drawn, naming what is on show. */
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { useContext, useEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_KNOWLEDGE_GRAPH_LABELS as L } from '../labels';
import { AgentWorldSurface } from './AgentWorldSurface';
import { AGENT_WORLD_COPY_EN as copy } from './agentWorldCopy';
import { afterStageEscape, escapeStep, type WorldKeySteps } from './useWorldKeys';
import { CITY_VIEW, WorldGraphContext, type GraphChrome, type RigChrome, type SceneChrome } from './worldGraph';
import { drawRequest, NARROW_VIEWS_QUERY, viewsLabel } from './WorldViewsMenu';

const local = new Map<string, string>();
beforeEach(() => {
    sessionStorage.clear();
    local.clear();
    vi.stubGlobal('localStorage', { getItem: (k: string) => local.get(k) ?? null, setItem: (k: string, v: string) => void local.set(k, String(v)), removeItem: (k: string) => void local.delete(k), clear: () => local.clear() });
});
afterEach(() => { sessionStorage.clear(); vi.unstubAllGlobals(); });

const openMenu = (testId: string) => {
    const details = screen.getByTestId(testId) as HTMLDetailsElement;
    act(() => { details.open = true; details.dispatchEvent(new Event('toggle')); });
    return within(details);
};

const VIEWS = [{ id: 'transit', label: 'City' }, { id: 'graph', label: 'Graph' }, { id: 'list', label: 'List' }];
const graphChrome = (extra: Partial<GraphChrome> = {}): GraphChrome => ({
    site: { status: 'ready' }, act: vi.fn(), search: vi.fn(), commits: [], sites: [], root: 'r1', sitesLabel: 'Sites', viewsLabel: 'Views', diagnostics: null,
    historyMessage: undefined, plan: undefined, selectRoot: vi.fn(), hasChanges: false, flat: false, setFlat: vi.fn(), showView: vi.fn(() => true), noWebgl: false,
    colourBy: vi.fn(() => true), heightBy: vi.fn(() => true), ask: vi.fn(() => true), reviewMarks: [], reviewCrew: null, pinpoint: undefined,
    view: CITY_VIEW, views: VIEWS, ...extra,
});
const sceneChrome = (extra: Partial<SceneChrome> = {}): SceneChrome => ({ crumbs: [{ depth: 0, name: 'shop' }], climb: vi.fn(), diagram: null, showDiagram: vi.fn(() => true), code: false, ...extra });

/** Publishes like the knowledge view: the graph, optionally its scene and rig. */
function FakeStage({ graph, scene, rig }: { graph?: GraphChrome; scene?: SceneChrome; rig?: RigChrome }) {
    const shell = useContext(WorldGraphContext);
    useEffect(() => {
        if (graph) shell?.publish(graph);
        if (scene) shell?.publishScene(scene);
        if (rig) shell?.publishRig(rig);
    }, []); // eslint-disable-line react-hooks/exhaustive-deps
    return <div data-testid="fake-stage" />;
}

describe('viewsLabel', () => {
    it('names the diagram on show, else the view away from the city, else Views', () => {
        expect(viewsLabel(copy, null, null)).toBe(copy.views);
        expect(viewsLabel(copy, { view: CITY_VIEW, views: VIEWS }, null)).toBe(copy.views);
        expect(viewsLabel(copy, { view: 'graph', views: VIEWS }, null)).toBe('Graph');
        expect(viewsLabel(copy, { view: 'graph', views: VIEWS }, { diagram: { name: 'ERD', mermaid: () => '', close: () => {} } })).toBe('Diagram: ERD');
    });
});

describe('regression: the Views menu is always drawn (it was hidden until a graph published)', () => {
    it('with no graph: the city is current, every other view is disabled with the review note, and Review is offered', () => {
        render(<AgentWorldSurface />);
        const views = openMenu('agent-world-views');
        const city = views.getByTestId(`agent-world-view-${CITY_VIEW}`) as HTMLButtonElement;
        expect(city.disabled).toBe(false);
        expect(city.getAttribute('aria-current')).toBe('true');
        expect(city.textContent).toBe(L.viewTransit);
        const graph = views.getByTestId('agent-world-view-graph') as HTMLButtonElement;
        expect(graph.disabled).toBe(true);
        expect(graph.title).toBe(copy.viewsNeedReview);
        expect(views.getByTestId('agent-world-views-note').textContent).toBe(copy.viewsNeedReview);
        expect(views.getByTestId('agent-world-views-review')).toBeTruthy();
        expect((views.getByTestId('agent-world-view-data') as HTMLButtonElement).disabled).toBe(true);
        expect(views.getByText(copy.viewsHeading)).toBeTruthy();
        expect(views.getByText(copy.diagramsHeading)).toBeTruthy();
    });

    it('the button follows the camera on show', () => {
        render(<AgentWorldSurface stage={<FakeStage graph={graphChrome({ view: 'graph' })} />} />);
        expect(screen.getByTestId('agent-world-views-label').textContent).toBe('Graph');
    });

    it('the diagram chips open a blueprint, and a route chip switches the view', () => {
        const graph = graphChrome(), scene = sceneChrome();
        render(<AgentWorldSurface stage={<FakeStage graph={graph} scene={scene} />} />);
        const views = openMenu('agent-world-views');
        fireEvent.click(views.getByText(L.surface.code.erd));
        expect(scene.showDiagram).toHaveBeenLastCalledWith('erd');
        fireEvent.click(openMenu('agent-world-views').getByText(L.surface.code.sequenceDiagram));
        expect(graph.showView).toHaveBeenLastCalledWith('sequence');
    });

    it('regression: with a graph the shell draws no Data stand-in of its own: the camera rows (Data among them, in registry order) are the knowledge view\'s', () => {
        render(<AgentWorldSurface stage={<FakeStage graph={graphChrome()} />} />);
        expect(openMenu('agent-world-views').queryByTestId('agent-world-view-data')).toBeNull();
    });

    it('regression: picking a row closes the menu (ONE rule in PopMenu, so every menu benefits)', () => {
        const graph = graphChrome();
        render(<AgentWorldSurface stage={<FakeStage graph={graph} />} />);
        fireEvent.click(openMenu('agent-world-more').getByTestId('agent-world-more-view-graph'));
        expect((screen.getByTestId('agent-world-more') as HTMLDetailsElement).open).toBe(false);
        // A row that opens more inside its menu (`keepOpen`) leaves it open.
        vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === NARROW_VIEWS_QUERY, media: query, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
        fireEvent.click(openMenu('agent-world-more').getByTestId('agent-world-more-diagrams'));
        expect((screen.getByTestId('agent-world-more') as HTMLDetailsElement).open).toBe(true);
    });

    it('regression: "Ask an agent to draw one…" puts a request naming the diagram and its district in the composer (no toast)', () => {
        const compose = vi.fn(), say = vi.fn();
        const scene = sceneChrome({ diagram: { name: 'ERD', where: 'orders', mermaid: () => '', close: vi.fn() } });
        render(<AgentWorldSurface onMore={say} stage={<FakeStage graph={graphChrome({ compose })} scene={scene} />} />);
        fireEvent.click(openMenu('agent-world-views').getByTestId('agent-world-diagram-ask'));
        expect(compose).toHaveBeenCalledWith(drawRequest(copy, scene));
        expect(compose.mock.calls[0]![0]).toContain('ERD');
        expect(compose.mock.calls[0]![0]).toContain('orders');
        expect(say).not.toHaveBeenCalled();
    });

    it('regression: with no composer the ask is disabled, never a "not wired" toast', () => {
        render(<AgentWorldSurface stage={<FakeStage graph={graphChrome()} />} />);
        expect((openMenu('agent-world-views').getByTestId('agent-world-diagram-ask') as HTMLButtonElement).disabled).toBe(true);
    });
});

describe('regression: the View crumb (mockup renderCrumbs: "⌂ › View: X")', () => {
    it('shows away from the city; home and Esc return to the city', () => {
        const graph = graphChrome({ view: 'graph' });
        render(<AgentWorldSurface stage={<FakeStage graph={graph} />} />);
        const crumbs = screen.getByTestId('agent-world-crumbs');
        expect(crumbs.textContent).toContain('View: Graph');
        fireEvent.click(within(crumbs).getByRole('button', { name: copy.home }));
        expect(graph.showView).toHaveBeenLastCalledWith(CITY_VIEW);
    });

    it('is not drawn at the city', () => {
        render(<AgentWorldSurface stage={<FakeStage graph={graphChrome()} />} />);
        expect(screen.queryByTestId('agent-world-crumbs')).toBeNull();
    });

    it('Esc leaves another view last, after the stage\'s steps and the blueprint (mockup M:4490-4505)', () => {
        const leaveView = vi.fn(), closeDiagram = vi.fn();
        const steps: WorldKeySteps = { find: () => null, coachOpen: false, closeCoach: vi.fn(), fullView: false, closeFull: vi.fn(), drawerOpen: false, closeDrawer: vi.fn(),
            walking: () => false, stopWalking: vi.fn(), focus: null, toggleDrawer: vi.fn(), showSelected: vi.fn(), leaveView, closeDiagram };
        expect(escapeStep(steps, null)).toBe(false);
        expect(afterStageEscape(steps)).toBe(true);
        expect(closeDiagram).toHaveBeenCalledTimes(1);
        expect(leaveView).not.toHaveBeenCalled();
        expect(afterStageEscape({ ...steps, closeDiagram: undefined })).toBe(true);
        expect(leaveView).toHaveBeenCalledTimes(1);
        expect(afterStageEscape({ ...steps, closeDiagram: undefined, leaveView: undefined })).toBe(false);
    });

    it('regression: over a drawn stage the shell waits for it: a key the stage took (a pick, a floor) does not also close the blueprint', () => {
        vi.useFakeTimers();
        try {
            const close = vi.fn();
            let stageTakes = true;
            const stageKey = (event: KeyboardEvent) => { if (event.key === 'Escape' && stageTakes) event.preventDefault(); };
            render(<AgentWorldSurface stage={<><div data-stage-host="" /><FakeStage graph={graphChrome()} scene={sceneChrome({ diagram: { name: 'ERD', mermaid: () => '', close } })} /></>} />);
            window.addEventListener('keydown', stageKey);
            fireEvent.keyDown(window, { key: 'Escape' });
            vi.runAllTimers();
            expect(close).not.toHaveBeenCalled();
            stageTakes = false;
            fireEvent.keyDown(window, { key: 'Escape' });
            vi.runAllTimers();
            expect(close).toHaveBeenCalledTimes(1);
            window.removeEventListener('keydown', stageKey);
        } finally {
            vi.useRealTimers();
        }
    });

    it('regression: Esc in the shell closes the blueprint before leaving the view, one per key', () => {
        const graph = graphChrome({ view: 'graph' }), close = vi.fn();
        render(<AgentWorldSurface stage={<FakeStage graph={graph} scene={sceneChrome({ diagram: { name: 'ERD', mermaid: () => '', close } })} />} />);
        fireEvent.keyDown(window, { key: 'Escape' });
        expect(close).toHaveBeenCalledTimes(1);
        expect(graph.showView).not.toHaveBeenCalled();
    });
});

describe('regression: More lists the Views (mockup moreMenuHtml)', () => {
    it('lists the same camera rows and Diagrams…, a row switching the view', () => {
        const graph = graphChrome();
        render(<AgentWorldSurface stage={<FakeStage graph={graph} />} />);
        const more = openMenu('agent-world-more');
        expect(more.getByText(copy.views)).toBeTruthy();
        for (const view of VIEWS) expect(more.getByTestId(`agent-world-more-view-${view.id}`)).toBeTruthy();
        expect(more.getByTestId('agent-world-more-diagrams').textContent).toBe(copy.diagrams);
        fireEvent.click(more.getByTestId('agent-world-more-view-graph'));
        expect(graph.showView).toHaveBeenLastCalledWith('graph');
    });

    it('regression: More › Views is the same list as the Views menu: Data listed disabled, with its reason (mockup M:3501, M:3508)', () => {
        render(<AgentWorldSurface stage={<FakeStage graph={graphChrome({ views: [...VIEWS, { id: 'data', label: L.viewData, disabled: true }] })} />} />);
        const data = openMenu('agent-world-more').getByTestId('agent-world-more-view-data') as HTMLButtonElement;
        expect(data.disabled).toBe(true);
        expect(data.title).toBe(copy.viewDataNone);
        expect((screen.getByTestId('agent-world-more-view-graph') as HTMLButtonElement).disabled).toBe(false);
    });

    it('regression: under 760px (the Views menu hidden) Diagrams… lists the diagrams inside More, from the same table', () => {
        vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === NARROW_VIEWS_QUERY, media: query, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
        const scene = sceneChrome();
        render(<AgentWorldSurface stage={<FakeStage graph={graphChrome()} scene={scene} />} />);
        const more = openMenu('agent-world-more');
        fireEvent.click(more.getByTestId('agent-world-more-diagrams'));
        const list = more.getByTestId('agent-world-more-diagram-list');
        expect(within(list).getByTestId('agent-world-more-diagram-family-data')).toBeTruthy();
        fireEvent.click(within(list).getByText(L.surface.code.erd));
        expect(scene.showDiagram).toHaveBeenLastCalledWith('erd');
    });

    it('at full width Diagrams… opens the Views menu, not a second list', () => {
        render(<AgentWorldSurface stage={<FakeStage graph={graphChrome()} />} />);
        fireEvent.click(openMenu('agent-world-more').getByTestId('agent-world-more-diagrams'));
        expect((screen.getByTestId('agent-world-views') as HTMLDetailsElement).open).toBe(true);
        expect(screen.queryByTestId('agent-world-more-diagram-list')).toBeNull();
    });
});

describe('regression: a session\'s bar takes the Views menu, and no copy of it stays on the right edge', () => {
    const barOf = (graph: GraphChrome, open?: () => void) => {
        const mount = document.createElement('div');
        document.body.append(mount);
        render(<AgentWorldSurface session={{ name: 'Shop', views: { mount, ...(open && { open }) } }} stage={<FakeStage graph={graph} />} />);
        return mount;
    };

    it('regression: the menu is drawn into the bar\'s place, once, and More lists neither the views nor the diagrams', () => {
        const mount = barOf(graphChrome());
        expect(screen.getAllByTestId('agent-world-views')).toHaveLength(1);
        expect(mount.contains(screen.getByTestId('agent-world-views'))).toBe(true);
        expect(within(mount).getByText(copy.diagramsHeading)).toBeTruthy();
        expect(screen.getByTestId('agent-world-view-tools').querySelector('.aw-views')).toBeNull();
        const more = openMenu('agent-world-more');
        expect(more.queryByTestId('agent-world-more-view-graph')).toBeNull();
        expect(more.queryByTestId('agent-world-more-diagrams')).toBeNull();
        mount.remove();
    });

    it('regression: a pick there still reaches the stage', () => {
        const graph = graphChrome();
        const mount = barOf(graph);
        fireEvent.click(within(mount).getByText(L.surface.code.sequenceDiagram));
        expect(graph.showView).toHaveBeenLastCalledWith('sequence');
        mount.remove();
    });
});

describe('drawRequest', () => {
    it('names the diagram on show and its district, else asks for a diagram of where you are', () => {
        expect(drawRequest(copy, sceneChrome({ diagram: { name: 'ERD', where: 'orders', mermaid: () => '', close: vi.fn() } })))
            .toBe(copy.diagramAskRequest.replace('{name}', 'ERD').replace('{where}', 'orders'));
        expect(drawRequest(copy, sceneChrome())).toBe(copy.diagramAskAny.replace('{where}', 'shop'));
    });
});

describe('regression: the rail is hidden in the List view (mockup body[data-view="list"] #zoomrail)', () => {
    it('draws the rail at the city and not in the List', () => {
        const first = render(<AgentWorldSurface stage={<FakeStage graph={graphChrome()} />} />);
        expect(screen.getByTestId('agent-world-zoomrail')).toBeTruthy();
        first.unmount();
        render(<AgentWorldSurface stage={<FakeStage graph={graphChrome({ view: 'list' })} />} />);
        expect(screen.queryByTestId('agent-world-zoomrail')).toBeNull();
    });
});

describe('regression: the coach shows on a drawn world with no graph (the empty lot), and ? reopens it', () => {
    it('opens on the first visit from the rig alone', () => {
        render(<AgentWorldSurface stage={<FakeStage rig={{ nav: vi.fn(), heading: 0, depth: 1 }} />} />);
        expect(screen.getByTestId('agent-world-coach')).toBeTruthy();
        fireEvent.click(screen.getByText(copy.coachSkip));
        expect(screen.queryByTestId('agent-world-coach')).toBeNull();
        fireEvent.click(screen.getByTestId('agent-world-zoomrail').querySelector('[data-nav="help"]')!);
        expect(screen.getByTestId('agent-world-coach')).toBeTruthy();
    });

    it('stays shut on a stage that draws without WebGL', () => {
        render(<AgentWorldSurface stage={<FakeStage rig={{ nav: vi.fn(), heading: 0, depth: 1, noWebgl: true }} />} />);
        expect(screen.queryByTestId('agent-world-coach')).toBeNull();
    });
});
