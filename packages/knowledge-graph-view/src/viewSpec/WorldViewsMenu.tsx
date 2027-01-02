/**
 * The World's Views menu (mockup viewsMenuHtml, M:3500-3505), in the session's bar (`WorldViewsInBar`) and, where there is no such
 * bar, on the right edge (`WorldViewsMenu`), ALWAYS drawn: "Views · the same marks, placed differently"
 * (the knowledge view portals its camera menu in, Data among them; before anything is reviewed the same cameras show, the
 * city current and the rest disabled, with the review action), then "Diagrams" (`WorldDiagramsList`): the families' chips
 * (`DIAGRAM_FAMILIES`, the catalogue), the open diagram's run report and import the stage portals in, and "Ask an agent to draw one…". The button names what is
 * on show. Under 760px the menu is hidden (`hx-760`) and More draws the same Diagrams list in place.
 */
import { useContext, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { Icon, IconBar } from '@builderforce/design-system/react';
import { DIAGRAM_ICONS } from './diagramIcons';
import type { KnowledgeGraphLabels } from '../labels';
import { CAMERAS } from '../surface/cameras';
import { CameraMenu, cameraMenuItems } from '../surface/CameraMenu';
import { DIAGRAM_FAMILIES, diagramRoute } from '../surface/diagrams/families';
import { fillTemplate } from '../template';
import type { AgentWorldCopy } from './agentWorldTypes';
import { DIAGRAM_FAMILY_COPY } from './diagramFamilyCopy';
import { MenuItem, PopMenu } from './PopMenu';
import { CITY_VIEW, type GraphChrome, type SceneChrome } from './worldGraph';
import { MORE_ITEMS, type MenuContext } from './worldMenus';
import { WorldModeContext } from './worldMode';

/** The width the Views menu hides under (`agentWorldSurface.css`: `@media (max-width:760px) { .hx-760 … }`). */
export const NARROW_VIEWS_QUERY = '(max-width: 760px)';

/** The viewport is narrow enough that the Views menu is hidden (no `matchMedia`: assume it is drawn). */
export const narrowViewport = (): boolean => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(NARROW_VIEWS_QUERY).matches;

const onNarrowChange = (changed: () => void): (() => void) => {
    const query = typeof window.matchMedia === 'function' ? window.matchMedia(NARROW_VIEWS_QUERY) : null;
    query?.addEventListener?.('change', changed);
    return () => query?.removeEventListener?.('change', changed);
};

/** `narrowViewport`, drawn again when a window or a turned phone crosses the width. */
export const useNarrowViewport = (): boolean => useSyncExternalStore(onNarrowChange, narrowViewport, () => false);

/** What the Views button says: the diagram on show, else the view away from the city, else "Views". */
export function viewsLabel(copy: AgentWorldCopy, graph: Pick<GraphChrome, 'view' | 'views'> | null, scene: Pick<SceneChrome, 'diagram'> | null): string {
    if (scene?.diagram) return fillTemplate(copy.diagramCurrent, { name: scene.diagram.name });
    const view = graph?.view;
    if (!view || view === CITY_VIEW) return copy.views;
    return graph?.views?.find((v) => v.id === view)?.label ?? copy.views;
}

/** The request "Ask an agent to draw one…" puts in the composer: the diagram on show (if any) and the district it is about. */
export function drawRequest(copy: AgentWorldCopy, scene: Pick<SceneChrome, 'diagram' | 'crumbs'> | null): string {
    const where = scene?.diagram?.where ?? scene?.crumbs.at(-1)?.name ?? '';
    return scene?.diagram ? fillTemplate(copy.diagramAskRequest, { name: scene.diagram.name, where }) : fillTemplate(copy.diagramAskAny, { where });
}

export interface WorldDiagramsListProps {
    copy: AgentWorldCopy;
    graph: GraphChrome | null;
    scene: SceneChrome | null;
    labels: KnowledgeGraphLabels;
    menu: MenuContext;
    /** The stage's full catalogue mount (the Views menu only: one mount). */
    setDiagrams?: (node: HTMLDivElement | null) => void;
    /** Called after a pick (More closes itself). */
    onPicked?: () => void;
    testId?: string;
}

/** "Diagrams": one row per family of chips, the stage's catalogue, then "Ask an agent to draw one…" (the composer). */
export function WorldDiagramsList({ copy, graph, scene, labels, menu, setDiagrams, onPicked, testId = 'agent-world-diagram' }: WorldDiagramsListProps) {
    const pickDiagram = (id: string, name: string, route: string | null) => {
        const shown = route ? graph?.showView(route) : scene?.showDiagram(id);
        if (!shown) menu.notWired(name);
        onPicked?.();
    };
    const compose = graph?.compose;
    return <>
        <h6>{copy.diagramsHeading}</h6>
        {DIAGRAM_FAMILIES.map((family) => <div key={family.id} className="aw-views__family" data-testid={`${testId}-family-${family.id}`}>
            <span className="aw-views__famname">{copy[DIAGRAM_FAMILY_COPY[family.id]]}</span>
            <IconBar mode="toggle" label={copy[DIAGRAM_FAMILY_COPY[family.id]]} value={family.items.find(([id]) => scene?.diagram?.name === labels.surface.code[id])?.[0] ?? null}
                onPick={(picked) => family.items.forEach(([id, kind]) => { if (id === picked) pickDiagram(id, labels.surface.code[id], diagramRoute(kind)); })}
                items={family.items.map(([id, kind]) => ({ id, label: labels.surface.code[id], icon: DIAGRAM_ICONS[id], disabled: diagramRoute(kind) ? !graph : !scene, data: { 'data-diagram': id } }))} />
        </div>)}
        {setDiagrams ? <div ref={setDiagrams} className="aw-views__diagrams" /> : null}
        {/* The request goes to the host's ONE composer (web: the world's Brain prompt; VS Code: the BuilderForce chat). */}
        <MenuItem icon={<Icon name="sparkles" size={14} />} testId={`${testId}-ask`} disabled={!compose} title={compose ? undefined : copy.viewsNeedReview}
            onClick={() => { compose?.(drawRequest(copy, scene)); onPicked?.(); }}>{copy.diagramAsk}</MenuItem>
    </>;
}

export interface WorldViewsMenuProps {
    copy: AgentWorldCopy;
    graph: GraphChrome | null;
    scene: SceneChrome | null;
    /** The knowledge view's labels (the cameras' and diagrams' names). */
    labels: KnowledgeGraphLabels;
    setViews: (node: HTMLDivElement | null) => void;
    setDiagrams: (node: HTMLDivElement | null) => void;
    menu: MenuContext;
}

/** What the Views menu holds: on the right edge in its own pop-up, and in a session's bar in the bar's (`WorldSession.views`). */
function WorldViewsList({ copy, graph, scene, labels, setViews, setDiagrams, menu }: WorldViewsMenuProps) {
    const review = MORE_ITEMS.find((item) => item.id === 'review');
    // With a graph the knowledge view portals its camera rows in (`SceneOverlay`: the registry in order, Data disabled with
    // why while there is no schema); before one, the same registry rows with the city alone enabled.
    return <>
        <h6>{copy.viewsHeading}</h6>
        {graph ? <div ref={setViews} className="aw-views__body" /> : <>
            <CameraMenu items={cameraMenuItems(labels, CAMERAS)} current={CITY_VIEW} onPick={() => undefined}
                enabled={(id) => id === CITY_VIEW} note={copy.viewsNeedReview} testId="agent-world-view" />
            <p className="aw-pop__note" data-testid="agent-world-views-note">{copy.viewsNeedReview}</p>
            {review ? <MenuItem icon={<Icon name={review.icon} size={14} />} testId="agent-world-views-review"
                onClick={() => review.run(menu, copy.review)}>{copy.review}</MenuItem> : null}
        </>}
        <CodeToolsItem copy={copy} testId="agent-world-code-tools" />
        <WorldDiagramsList copy={copy} graph={graph} scene={scene} labels={labels} menu={menu} setDiagrams={setDiagrams} />
    </>;
}

/** Brings out the city's questions, Colour and Height where the camera is not at the city, and puts them away (`useCodeTools`). */
export function CodeToolsItem({ copy, testId, onPicked }: { copy: AgentWorldCopy; testId: string; onPicked?: () => void }) {
    const { code } = useContext(WorldModeContext);
    return code?.offered ? <MenuItem icon={<Icon name="help" size={14} />} testId={testId} current={code.shown}
        onClick={() => { code.show(!code.shown); onPicked?.(); }}>{copy.codeTools}</MenuItem> : null;
}

export function WorldViewsMenu(props: WorldViewsMenuProps) {
    const label = viewsLabel(props.copy, props.graph, props.scene);
    return (
        <PopMenu className="aw-views hx-760" testId="agent-world-views" label={label} keepMounted
            summary={<><Icon name="layer-guides" size={16} /><span className="aw-sr" data-testid="agent-world-views-label">{label}</span></>}>
            {() => <WorldViewsList {...props} />}
        </PopMenu>
    );
}

/** The same menu, drawn into the place a session's bar keeps for it. The bar opens and closes it. */
export function WorldViewsInBar({ mount, ...props }: WorldViewsMenuProps & { mount: HTMLElement }) {
    const label = viewsLabel(props.copy, props.graph, props.scene);
    return createPortal(<div className="aw-pop__menu aw-views--bar" role="menu" aria-label={label} data-testid="agent-world-views"><WorldViewsList {...props} /></div>, mount);
}
