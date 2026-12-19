/** The header's tools, to the mockup (589-591): Views, search with Pinpoint, More. The shell's own header draws them at its end; a host with its own page header gets them portalled into it. */
import { useImperativeHandle, useRef, useState, type RefObject } from 'react';
import { Icon } from '@builderforce/design-system/react';
import type { AgentWorldCopy, WorldStage } from './agentWorldTypes';
import type { GraphChrome } from './worldGraph';
import { MenuItem, PopMenu } from './PopMenu';
import { DEFAULT_STAGES, MORE_ITEMS, type MenuContext } from './worldMenus';
import { usePublishProjectSites } from './worldProjectSites';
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
    menu: MenuContext;
    onPinpoint: () => void;
    compact?: boolean;
    searchRef: RefObject<{ focus(): void } | null>;
}

/** The methodology stages the header strip and More list: the host's, else the default five with their descriptions. */
export function stageStrip(copy: AgentWorldCopy, stages: readonly WorldStage[] | undefined): readonly (WorldStage & { desc?: string })[] {
    return stages?.length ? stages : DEFAULT_STAGES.map(s => ({ id: s.id, title: copy[s.labelKey], desc: copy[s.descKey] }));
}

export function WorldHeaderTools({ copy, graph, stages, onStage, places, query, onQuery, onPickPlace, setViews, menu, onPinpoint, searchRef, compact }: WorldHeaderToolsProps) {
    const [open, setOpen] = useState(false);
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
            {graph ? <PopMenu className="aw-views hx-760" testId="agent-world-views" label={copy.views} keepMounted
                summary={<><Icon name="layer-guides" size={16} /><span className="lbl hx-1500">{copy.views}</span> <span aria-hidden="true">▾</span></>}>
                {() => <div ref={setViews} className="aw-views__body" />}
            </PopMenu> : null}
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
                {needle && <span className="aw-search-results">{places.filter(row => row.title.toLocaleLowerCase().includes(needle)).map(row =>
                    <button key={row.id} type="button" onClick={() => { onQuery(''); setOpen(false); onPickPlace(row.id); }}>{row.title}</button>)}</span>}
            </label>}
            <PopMenu className="aw-more" testId="agent-world-more" label={copy.more} summaryClassName="aw-btn aw-iconbtn"
                summary={<Icon name="more-horizontal" size={16} />}>
                {close => <>
                    {MORE_ITEMS.map(item => <MenuItem key={item.id} icon={<Icon name={item.icon} size={14} />} testId={`agent-world-more-${item.id}`}
                        onClick={() => { close(); item.run(menu, copy[item.labelKey]); }}>{copy[item.labelKey]}</MenuItem>)}
                    <h6>{copy.stagesHeading}</h6>
                    {strip.map(row => <MenuItem key={row.id} onClick={() => { close(); onStage(row.id); }}>{row.title}</MenuItem>)}
                </>}
            </PopMenu>
        </>
    );
}
