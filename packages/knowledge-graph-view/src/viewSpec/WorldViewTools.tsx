/**
 * How you look at the World, on its right edge over the control column: the Views menu (unless the session's bar has it), then More (search with Pinpoint, review,
 * flat / 3D, the cameras and diagrams, what is not offered here). The search opens over the stage, from More or from What's
 * where, and is not drawn until then.
 */
import { useEffect, useImperativeHandle, useRef, useState, type ReactNode, type RefObject } from 'react';
import { Icon } from '@builderforce/design-system/react';
import type { AgentWorldCopy } from './agentWorldTypes';
import { CITY_VIEW, type GraphChrome, type SceneChrome } from './worldGraph';
import type { KnowledgeGraphLabels } from '../labels';
import { MenuItem, PopMenu } from './PopMenu';
import { CodeToolsItem, narrowViewport, WorldDiagramsList, WorldViewsInBar, WorldViewsMenu } from './WorldViewsMenu';
import type { WorldViewsPlace } from './useSessionDetails';
import { CAMERAS } from '../surface/cameras';
import { CameraMenu, cameraMenuItems } from '../surface/CameraMenu';
import { MORE_ITEMS, type MenuContext } from './worldMenus';
import { usePublishProjectSites } from './worldProjectSites';
import { WorldSearchResults } from './WorldSearchResults';
import './worldHeader.css';

export interface WorldViewToolsProps {
    copy: AgentWorldCopy;
    graph: GraphChrome | null;
    places: readonly { id: string; title: string }[];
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
    /** The session's bar has the Views menu: it is drawn there, and nothing of it here. */
    viewsPlace?: WorldViewsPlace | undefined;
    searchRef: RefObject<{ focus(): void } | null>;
    /** What is not offered and why, at the end of the More menu. */
    absent?: ReactNode;
}

type WorldSearchProps = Pick<WorldViewToolsProps, 'copy' | 'graph' | 'places' | 'query' | 'onQuery' | 'onPickPlace' | 'onPinpoint'> & { /** `back`: the keyboard goes back to what opened it, not on to what the person pressed. */ onClose: (back?: boolean) => void };

/** The search over the stage: its words, Pinpoint and the hits. Esc clears the words and closes it; so does leaving it. */
function WorldSearch({ copy, graph, places, query, onQuery, onPickPlace, onPinpoint, onClose }: WorldSearchProps) {
    const input = useRef<HTMLInputElement>(null);
    // More gives the keyboard back to its own button as it closes, so the field takes it once that is done.
    useEffect(() => { input.current?.focus(); }, []);
    return (
        <label className="aw-field aw-header__search hsearch aw-header__search--pop" data-testid="agent-world-search"
            onBlur={event => { if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) onClose(); }}
            onKeyDown={event => {
                if (event.key !== 'Escape') return;
                event.preventDefault();
                event.stopPropagation();
                if (query) onQuery('');
                onClose(true);
            }}>
            <span className="aw-sr">{copy.search}</span>
            <Icon name="search" size={14} />
            <input ref={input} autoFocus type="search" placeholder={copy.search} aria-label={copy.search} value={query} onChange={event => onQuery(event.target.value)} />
            <button type="button" className="aw-pinpoint" data-testid="agent-world-pinpoint" aria-label={copy.pinpoint} title={copy.pinpoint} onClick={onPinpoint}><Icon name="camera" size={15} /></button>
            <WorldSearchResults needle={query.trim().toLocaleLowerCase()} places={places} files={graph?.searchFiles}
                onPickPlace={id => { onQuery(''); onClose(); onPickPlace(id); }}
                onPickFile={graph?.openFile ? ref => { onClose(); graph.openFile?.(ref); } : undefined} />
        </label>
    );
}

export function WorldViewTools({ copy, graph, scene, labels, places, query, onQuery, onPickPlace, setViews, setDiagrams, menu, onPinpoint, onOpenViews, viewsPlace, searchRef, absent }: WorldViewToolsProps) {
    const [searching, setSearching] = useState(false);
    const [moreDiagrams, setMoreDiagrams] = useState(false);
    const box = useRef<HTMLDivElement>(null);
    useImperativeHandle(searchRef, () => ({
        focus: () => {
            const field = box.current?.querySelector<HTMLInputElement>('.aw-header__search input');
            if (field) field.focus();
            else setSearching(true);
        },
    }));
    const closeSearch = (back?: boolean) => {
        setSearching(false);
        if (back) box.current?.querySelector<HTMLElement>('[data-testid="agent-world-more"] > summary')?.focus();
    };
    // Under a host's page header its project picker lists the sites (the shell's own project menu is not drawn there).
    usePublishProjectSites(graph, copy.sitesHeading);
    const views = { copy, graph, scene, labels, setViews, setDiagrams, menu };
    return (
        <div ref={box} className="hud aw-viewtools" role="group" aria-label={copy.viewControls} data-testid="agent-world-view-tools">
            {!viewsPlace ? <WorldViewsMenu {...views} /> : viewsPlace.mount ? <WorldViewsInBar {...views} mount={viewsPlace.mount} /> : null}
            <PopMenu className="aw-more" testId="agent-world-more" label={copy.more} summaryClassName="aw-btn aw-iconbtn"
                summary={<Icon name="more-horizontal" size={16} />}>
                {close => <>
                    {MORE_ITEMS.map(item => <MenuItem key={item.id} icon={<Icon name={item.icon} size={14} />} testId={`agent-world-more-${item.id}`}
                        onClick={() => { close(); item.run(menu, copy[item.labelKey]); }}>{copy[item.labelKey]}</MenuItem>)}
                    {/* Views (mockup moreMenuHtml, M:3507): the same camera rows as the Views menu, then Diagrams… opening it. With Views in
                        the session's bar they are there at every width, so they are not listed here again. */}
                    {viewsPlace ? null : <><h6>{copy.views}</h6>
                    <CameraMenu items={graph?.views ?? cameraMenuItems(labels, CAMERAS)} current={graph?.view ?? CITY_VIEW} testId="agent-world-more-view"
                        enabled={graph ? undefined : id => id === CITY_VIEW} note={graph ? copy.viewDataNone : copy.viewsNeedReview}
                        onPick={id => { close(); if (!graph?.showView(id)) menu.notWired(copy.views); }} />
                    <CodeToolsItem copy={copy} testId="agent-world-more-code-tools" onPicked={close} />
                    {/* Diagrams… opens the Views menu; where that is hidden (under 760px) or not drawn, the same list opens here. */}
                    <MenuItem icon={<Icon name="layer-guides" size={14} />} testId="agent-world-more-diagrams" current={moreDiagrams} keepOpen
                        onClick={() => {
                            if (!narrowViewport() && onOpenViews()) { close(); setMoreDiagrams(false); }
                            else setMoreDiagrams(shown => !shown);
                        }}>{copy.diagrams}</MenuItem>
                    {moreDiagrams ? <div className="aw-more__diagrams" data-testid="agent-world-more-diagram-list">
                        <WorldDiagramsList copy={copy} graph={graph} scene={scene} labels={labels} menu={menu} testId="agent-world-more-diagram"
                            onPicked={() => { close(); setMoreDiagrams(false); }} />
                    </div> : null}</>}
                    {absent}
                </>}
            </PopMenu>
            {searching ? <WorldSearch copy={copy} graph={graph} places={places} query={query} onQuery={onQuery} onPickPlace={onPickPlace} onPinpoint={onPinpoint} onClose={closeSearch} /> : null}
        </div>
    );
}
