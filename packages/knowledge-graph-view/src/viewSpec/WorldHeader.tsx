/** The shell's header, to the mockup (583-592): brand, project menu, methodology strip, Views, search with Pinpoint, More. Presentation only; state is the shell's. */
import type { RefObject } from 'react';
import { Icon } from '@builderforce/design-system/react';
import type { AgentWorldCopy, LibraryAction, WorldStage } from './agentWorldTypes';
import type { GraphChrome } from './worldGraph';
import { MenuItem, PopMenu } from './PopMenu';
import { DEFAULT_STAGES, MORE_ITEMS, type MenuContext } from './worldMenus';

export interface WorldHeaderPlace { id: string; title: string }

const LIBRARY: readonly { id: LibraryAction; labelKey: keyof AgentWorldCopy; icon: 'folder' | 'add-object' | 'share-canvas' }[] = [
    { id: 'open', labelKey: 'openLibrary', icon: 'folder' },
    { id: 'new', labelKey: 'newProject', icon: 'add-object' },
    { id: 'share', labelKey: 'share', icon: 'share-canvas' },
];

export interface WorldHeaderProps {
    copy: AgentWorldCopy;
    graph: GraphChrome | null;
    siteName?: string | undefined;
    /** The host's stages; absent ⇒ the default five with no current or ready marks. */
    stages?: readonly WorldStage[] | undefined;
    onStage: (id: string) => void;
    places: readonly WorldHeaderPlace[];
    query: string;
    onQuery: (value: string) => void;
    onPickPlace: (id: string) => void;
    /** The mount point the knowledge view portals its Views menu into. */
    setViews: (node: HTMLDivElement | null) => void;
    menu: MenuContext;
    projects?: readonly { id: string; title: string; current?: boolean }[] | undefined;
    onProject?: ((id: string) => void) | undefined;
    onLibrary: (action: LibraryAction, label: string) => void;
    onPinpoint: () => void;
    searchRef: RefObject<HTMLInputElement | null>;
}

export function WorldHeader({ copy, graph, siteName, stages, onStage, places, query, onQuery, onPickPlace, setViews, menu, projects, onProject, onLibrary, onPinpoint, searchRef }: WorldHeaderProps) {
    const title = graph?.sites.find(s => s.rootId === graph.root)?.title ?? siteName ?? graph?.sites[0]?.title ?? copy.signTitle;
    const needle = query.trim().toLocaleLowerCase();
    const strip: readonly (WorldStage & { desc?: string })[] = stages?.length ? stages
        : DEFAULT_STAGES.map(s => ({ id: s.id, title: copy[s.labelKey], desc: copy[s.descKey] }));
    return (
        <header className="aw-header" data-testid="agent-world-header">
            <span className="aw-brand"><Icon name="three-d" size={20} /><span className="hx-1700">{copy.brand}</span></span>
            <PopMenu className="aw-project" testId="agent-world-project" label={copy.projectMenu} title={copy.projectMenu + ': ' + title}
                summary={<><Icon name="folder" size={16} /><span className="lbl">{title} <span aria-hidden="true">▾</span></span></>}>
                {close => <>
                    {projects?.length ? <><h6>{copy.projectHeading}</h6>{projects.map(p =>
                        <MenuItem key={p.id} icon={<Icon name="home" size={14} />} current={p.current} onClick={() => { onProject?.(p.id); close(); }}>{p.title}</MenuItem>)}</> : null}
                    <h6>{graph?.sitesLabel ?? copy.sitesHeading}</h6>
                    {graph?.sites.length ? graph.sites.map(s =>
                        <MenuItem key={s.rootId} icon={<Icon name="globe" size={14} />} current={s.rootId === graph.root} onClick={() => { graph.selectRoot(s.rootId); close(); }}>{s.title}</MenuItem>)
                        : <p className="aw-pop__note">{title}</p>}
                    <h6>{copy.library}</h6>
                    {LIBRARY.map(item => <MenuItem key={item.id} icon={<Icon name={item.icon} size={14} />} testId={`agent-world-library-${item.id}`}
                        onClick={() => { onLibrary(item.id, copy[item.labelKey]); close(); }}>{copy[item.labelKey]}</MenuItem>)}
                    <p className="aw-pop__note">{copy.saved}</p>
                </>}
            </PopMenu>
            <nav className="aw-stage-strip meth" aria-label={copy.stagesHeading} data-testid="agent-world-stages">{strip.map(row =>
                <button key={row.id} type="button" className="ds-chip pill" title={row.desc ?? row.title} data-ready={row.ready || undefined}
                    aria-current={row.current ? 'step' : undefined} onClick={() => onStage(row.id)}>{row.title}</button>)}</nav>
            <span className="aw-spacer" />
            {graph ? <PopMenu className="aw-views hx-760" testId="agent-world-views" label={copy.views} keepMounted
                summary={<><Icon name="layer-guides" size={16} /><span className="lbl hx-1500">{copy.views}</span> <span aria-hidden="true">▾</span></>}>
                {() => <div ref={setViews} className="aw-views__body" />}
            </PopMenu> : null}
            <label className="aw-field aw-header__search hsearch hx-760">
                <span className="aw-sr">{copy.search}</span>
                <Icon name="search" size={14} />
                <input ref={searchRef} type="search" placeholder={copy.search} aria-label={copy.search} value={query} onChange={event => onQuery(event.target.value)} onKeyDown={event => {
                    if (event.key === 'Escape' && query) { event.preventDefault(); event.stopPropagation(); onQuery(''); }
                }} />
                <button type="button" className="aw-pinpoint" data-testid="agent-world-pinpoint" aria-label={copy.pinpoint} title={copy.pinpoint} onClick={onPinpoint}><Icon name="camera" size={15} /></button>
                {needle && <span className="aw-search-results">{places.filter(row => row.title.toLocaleLowerCase().includes(needle)).map(row =>
                    <button key={row.id} type="button" onClick={() => { onQuery(''); onPickPlace(row.id); }}>{row.title}</button>)}</span>}
            </label>
            <PopMenu className="aw-more" testId="agent-world-more" label={copy.more} summaryClassName="aw-btn aw-iconbtn"
                summary={<Icon name="more-horizontal" size={16} />}>
                {close => <>
                    {MORE_ITEMS.map(item => <MenuItem key={item.id} icon={<Icon name={item.icon} size={14} />} testId={`agent-world-more-${item.id}`}
                        onClick={() => { close(); item.run(menu, copy[item.labelKey]); }}>{copy[item.labelKey]}</MenuItem>)}
                    <h6>{copy.stagesHeading}</h6>
                    {strip.map(row => <MenuItem key={row.id} onClick={() => { close(); onStage(row.id); }}>{row.title}</MenuItem>)}
                </>}
            </PopMenu>
        </header>
    );
}
