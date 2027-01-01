/** The header's tools, to the mockup (589-591): Views, search with Pinpoint, More. The shell's own header draws them at its end; a host with its own page header gets them portalled into it. */
import { useImperativeHandle, useRef, useState, type ReactNode, type RefObject } from 'react';
import { Icon } from '@builderforce/design-system/react';
import type { AgentWorldCopy, WorldStage } from './agentWorldTypes';
import { CITY_VIEW, type GraphChrome, type SceneChrome } from './worldGraph';
import type { KnowledgeGraphLabels } from '../labels';
import { MenuItem, PopMenu } from './PopMenu';
import { narrowViewport, WorldDiagramsList, WorldViewsMenu } from './WorldViewsMenu';
import { CAMERAS } from '../surface/cameras';
import { CameraMenu, cameraMenuItems } from '../surface/CameraMenu';
import { DEFAULT_STAGES, MORE_ITEMS, type MenuContext } from './worldMenus';
import { usePublishProjectSites } from './worldProjectSites';
import { WorldSearchResults } from './WorldSearchResults';
import './worldHeader.css';

export interface WorldHeaderPlace { id: string; title: string }

export interface WorldHeaderToolsProps {
    copy: AgentWorldCopy;
    graph: GraphChrome | null;
    /** The host's stages; absent ⇒ the default five with no current or ready marks. */
    stages?: readonly WorldStage[] | undefined;
    onStage: (id: string) => void;
    places: readonly WorldHeaderPlace[];
    query: string;
    onQuery: (value: string) => void;
    onPickPlace: (id: string) => void;
    /** The mount point the knowledge view portals its Views menu into. */
    setViews: (node: HTMLDivElement | null) => void;
    /** The Views menu's Diagrams mount (the stage's full catalogue and import). */
    setDiagrams: (node: HTMLDivElement | null) => void;
    /** The stage's scene (the diagram on show, how to open one); null before it publishes. */
    scene: SceneChrome | null;
    /** The knowledge view's labels: the cameras' and diagrams' names. */
    labels: KnowledgeGraphLabels;
    menu: MenuContext;
    onPinpoint: () => void;
    /** Opens the Views menu (More's "Diagrams…"); false when it is not drawn here (More then lists the diagrams itself). */
    onOpenViews: () => boolean;
    compact?: boolean;
    searchRef: RefObject<{ focus(): void } | null>;
    /** The session's own controls, before the tools. Absent ⇒ the host's page header has them. */
    controls?: ReactNode;
    /** What is not offered and why, at the end of the More menu. */
    absent?: ReactNode;
}

/** The methodology stages the header strip and More list: the host's, else the default five with their descriptions. */
export function stageStrip(copy: AgentWorldCopy, stages: readonly WorldStage[] | undefined): readonly (WorldStage & { desc?: string })[] {
    return stages?.length ? stages : DEFAULT_STAGES.map(s => ({ id: s.id, title: copy[s.labelKey], desc: copy[s.descKey] }));
}

export function WorldHeaderTools({ copy, graph, scene, labels, stages, onStage, places, query, onQuery, onPickPlace, setViews, setDiagrams, menu, onPinpoint, onOpenViews, searchRef, compact, controls, absent }: WorldHeaderToolsProps) {
    const [open, setOpen] = useState(false);
    const [moreDiagrams, setMoreDiagrams] = useState(false);
    const trigger = useRef<HTMLButtonElement>(null);
    const input = useRef<HTMLInputElement>(null);
    const expand = () => {
        if (input.current) input.current.focus();
        else setOpen(true);
    };
    useImperativeHandle(searchRef, () => ({ focus: expand }));
    const needle = query.trim().toLocaleLowerCase();
    const strip = stageStrip(copy, stages);
    // Under a host's page header its project picker lists the sites (the shell's own project menu is not drawn there).
    usePublishProjectSites(graph, copy.sitesHeading);
    return (
        <>
            {controls ? <div className="aw-header__controls" role="group" aria-label={copy.sessionControls} data-testid="agent-world-controls">{controls}</div> : null}
            <WorldViewsMenu copy={copy} graph={graph} scene={scene} labels={labels} setViews={setViews} setDiagrams={setDiagrams} menu={menu} />
            {compact && <button type="button" ref={trigger} className="aw-btn aw-iconbtn" title={copy.search}
                aria-label={copy.search} aria-expanded={open} onClick={() => open ? setOpen(false) : expand()}>
                <Icon name="search" size={16} />
            </button>}
            {/* Never hidden at any width: with no Places menu the search is how a phone without WebGL opens a place. In a
                host's compact top bar it opens from the magnifier as a popover over the stage. */}
            {(!compact || open) && <label className={`aw-field aw-header__search hsearch${compact ? ' aw-header__search--pop' : ''}`}
                onBlur={event => {
                    if (compact && event.relatedTarget !== trigger.current && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);
                }}
                onKeyDown={event => {
                    if (event.key !== 'Escape' || (!compact && !query)) return;
                    event.preventDefault();
                    event.stopPropagation();
                    if (query) onQuery('');
                    if (compact) { setOpen(false); trigger.current?.focus(); }
                }}>
                <span className="aw-sr">{copy.search}</span>
                <Icon name="search" size={14} />
                <input ref={input} autoFocus={compact} type="search" placeholder={copy.search} aria-label={copy.search} value={query} onChange={event => onQuery(event.target.value)} />
                <button type="button" className="aw-pinpoint" data-testid="agent-world-pinpoint" aria-label={copy.pinpoint} title={copy.pinpoint} onClick={onPinpoint}><Icon name="camera" size={15} /></button>
                <WorldSearchResults needle={needle} places={places} files={graph?.searchFiles}
                    onPickPlace={id => { onQuery(''); setOpen(false); onPickPlace(id); }}
                    onPickFile={graph?.openFile ? ref => { setOpen(false); graph.openFile?.(ref); } : undefined} />
            </label>}
            <PopMenu className="aw-more" testId="agent-world-more" label={copy.more} summaryClassName="aw-btn aw-iconbtn"
                summary={<Icon name="more-horizontal" size={16} />}>
                {close => <>
                    {MORE_ITEMS.map(item => <MenuItem key={item.id} icon={<Icon name={item.icon} size={14} />} testId={`agent-world-more-${item.id}`}
                        onClick={() => { close(); item.run(menu, copy[item.labelKey]); }}>{copy[item.labelKey]}</MenuItem>)}
                    {/* Views (mockup moreMenuHtml, M:3507): the same camera rows as the Views menu, then Diagrams… opening it. */}
                    <h6>{copy.views}</h6>
                    <CameraMenu items={graph?.views ?? cameraMenuItems(labels, CAMERAS)} current={graph?.view ?? CITY_VIEW} testId="agent-world-more-view"
                        enabled={graph ? undefined : id => id === CITY_VIEW} note={graph ? copy.viewDataNone : copy.viewsNeedReview}
                        onPick={id => { close(); if (!graph?.showView(id)) menu.notWired(copy.views); }} />
                    {/* Diagrams… opens the Views menu; where that is hidden (under 760px) or not drawn, the same list opens here. */}
                    <MenuItem icon={<Icon name="layer-guides" size={14} />} testId="agent-world-more-diagrams" current={moreDiagrams} keepOpen
                        onClick={() => {
                            if (!narrowViewport() && onOpenViews()) { close(); setMoreDiagrams(false); }
                            else setMoreDiagrams(shown => !shown);
                        }}>{copy.diagrams}</MenuItem>
                    {moreDiagrams ? <div className="aw-more__diagrams" data-testid="agent-world-more-diagram-list">
                        <WorldDiagramsList copy={copy} graph={graph} scene={scene} labels={labels} menu={menu} testId="agent-world-more-diagram"
                            onPicked={() => { close(); setMoreDiagrams(false); }} />
                    </div> : null}
                    <h6>{copy.stagesHeading}</h6>
                    {strip.map(row => <MenuItem key={row.id} onClick={() => { close(); onStage(row.id); }}>{row.title}</MenuItem>)}
                    {absent}
                </>}
            </PopMenu>
        </>
    );
}
