import { Icon, type IconName } from '@builderforce/design-system/react';
import { useRef, useState, type ReactNode } from 'react';
import type { AgentWorldCopy, AgentWorldRow, AgentWorldTab, PlaceGroupId, PlaceTab } from './agentWorldTypes';
import { AGENT_WORLD_TABS, PLACE_GROUPS } from './agentWorldTypes';

const TAB_COPY: Record<AgentWorldTab, keyof AgentWorldCopy> = {
    needsYou: 'tabNeedsYou',
    chats: 'tabChats',
    agents: 'tabAgents',
    selected: 'tabSelected',
    reviews: 'tabReviews',
    changes: 'tabChanges',
    places: 'tabPlaces',
    editor: 'tabEditor',
};

const TAB_ICONS: Record<AgentWorldTab, IconName> = {
    needsYou: 'alert', chats: 'message', agents: 'people', selected: 'cursor', reviews: 'code', changes: 'activity', places: 'pin', editor: 'code',
};

const EMPTY_COPY: Record<AgentWorldTab, keyof AgentWorldCopy> = {
    needsYou: 'emptyNeedsYou',
    chats: 'emptyChats',
    agents: 'emptyAgents',
    selected: 'emptySelected',
    reviews: 'emptyReviews',
    changes: 'emptyChanges',
    places: 'emptyPlaces',
    editor: 'emptyEditor',
};

const PLACE_COPY: Record<PlaceTab, keyof AgentWorldCopy> = {
    room: 'placeRoom',
    tests: 'placeTests',
    patterns: 'placePatterns',
    api: 'placeApi',
    domains: 'placeDomains',
    fix: 'placeFix',
    simulate: 'placeSimulate',
    preview: 'appPreview',
    files: 'appFiles',
    media: 'appMedia',
    versions: 'appVersions',
    agent: 'appAgent',
    train: 'appTrain',
    state: 'appState',
};

function Rows({ rows, watchingLabel }: { rows: readonly AgentWorldRow[]; watchingLabel?: string }) {
    if (rows.length === 0) return null;
    return (
        <ul className="aw-rows">
            {rows.map((row) => (
                <li key={row.id}>
                    <span>{row.title}</span>
                    {row.detail ? <small>{row.detail}</small> : null}
                    {watchingLabel && 'watching' in row && (row as { watching?: boolean }).watching ? <small>{watchingLabel}</small> : null}
                </li>
            ))}
        </ul>
    );
}

export function LeftDrawer({
    copy, open, tab, onToggle, onClose, onTab, rows, selected, panels, placeTab, onPlaceTab, onPlace, placePanel, wide, graphMount, needsCount, placeGroup, override,
}: {
    copy: AgentWorldCopy;
    open: boolean;
    tab: AgentWorldTab;
    onToggle: () => void;
    onClose: () => void;
    onTab: (tab: AgentWorldTab) => void;
    rows: Record<AgentWorldTab, readonly AgentWorldRow[]>;
    selected: AgentWorldRow | null;
    panels?: Partial<Record<AgentWorldTab, ReactNode>>;
    placeTab: PlaceTab;
    onPlaceTab: (tab: PlaceTab) => void;
    onPlace?: (id: string) => void;
    placePanel?: ReactNode;
    wide?: boolean;
    graphMount?: ((element: HTMLDivElement | null) => void) | undefined;
    /** The count chip on Needs you (mockup: `.ds-chip.count`). */
    needsCount?: number;
    /** The group of the place you are at: the place bar shows only its tabs. */
    placeGroup: PlaceGroupId;
    /** A full view or an open object: shown instead of the tab's body, with the place bar hidden. */
    override?: ReactNode;
}) {
    const drawer = useRef<HTMLDivElement>(null);
    const [widths, setWidths] = useState<{ regular?: number; wide?: number }>({});
    const widthKey = wide ? 'wide' : 'regular';
    const resize = (width: number) => {
        const available = drawer.current?.parentElement?.clientWidth ?? width;
        setWidths(previous => ({ ...previous, [widthKey]: Math.min(Math.max(200, width), available - 28) }));
    };
    const panel = panels?.[tab];
    const list = tab === 'selected' ? (selected ? [selected] : []) : rows[tab];
    const placeList = tab === 'places' && list.length > 0;
    return (
        <div ref={drawer} className="aw-drawer" style={open && widths[widthKey] ? { width: widths[widthKey] } : undefined} data-open={open} data-wide={wide || undefined} data-testid="agent-world-drawer">
            {!open && <button
                type="button"
                className="aw-chevron"
                aria-expanded={open}
                aria-label={open ? copy.closePanel : copy.openPanel}
                data-testid="agent-world-chevron"
                onClick={onToggle}
            >
                <Icon name="chevron-right" size={14} />
            </button>}
            {open ? (
                <div className="aw-drawer__body">
                    <div className="aw-drawer__head">
                        <div className="aw-tabs" role="tablist" aria-label={copy.aria}>
                            {AGENT_WORLD_TABS.filter(id => id !== 'editor' || panels?.editor).map((id) => (
                                <button
                                    key={id}
                                    type="button"
                                    className="aw-tab"
                                    role="tab"
                                    id={`aw-tab-${id}`}
                                    aria-selected={tab === id}
                                    aria-label={copy[TAB_COPY[id]]} title={copy[TAB_COPY[id]]}
                                    data-testid={`agent-world-tab-${id}`}
                                    onClick={() => onTab(id)}
                                >
                                    <Icon name={TAB_ICONS[id]} size={15} /><span>{copy[TAB_COPY[id]]}</span>
                                    {id === 'needsYou' && needsCount ? <span className="ds-chip count" data-testid="agent-world-needs-count">{needsCount}</span> : null}
                                </button>
                            ))}
                        </div>
                        <button type="button" className="aw-chevron aw-close" aria-expanded={open} aria-label={copy.closePanel} data-testid="agent-world-close" onClick={onClose}>
                            <Icon name="chevron-left" size={14} />
                        </button>
                    </div>
                    {tab === 'places' && !override ? (
                        <div className="aw-tabs aw-placebar" role="tablist" aria-label={copy.tabPlaces}>
                            {PLACE_GROUPS.map(group => <button key={group.id} type="button" className="aw-placebar__group" aria-pressed={group.id === placeGroup}
                                data-testid={`agent-world-place-group-${group.id}`} onClick={() => onPlaceTab(group.tabs[0]!)}>{copy[group.labelKey]}</button>)}
                            {(PLACE_GROUPS.find(group => group.id === placeGroup)?.tabs ?? []).map((id) => (
                                <button
                                    key={id}
                                    type="button"
                                    className="aw-tab"
                                    role="tab"
                                    aria-selected={placeTab === id}
                                    data-testid={`agent-world-place-${id}`}
                                    onClick={() => onPlaceTab(id)}
                                >
                                    {copy[PLACE_COPY[id]]}
                                </button>
                            ))}
                        </div>
                    ) : null}
                    {override ? <div className="aw-drawer__panel">{override}</div> : <div className="aw-drawer__panel" role="tabpanel" aria-labelledby={`aw-tab-${tab}`}>
                        {placeList ? (
                            <ul className="aw-rows">
                                {list.map((row) => (
                                    <li key={row.id}>
                                        <button type="button" className="aw-btn" onClick={() => onPlace?.(row.id)}>{row.title}</button>
                                        {row.detail ? <small>{row.detail}</small> : null}
                                    </li>
                                ))}
                            </ul>
                        ) : null}
                        {panel ?? (tab === 'places' ? placePanel : null)}
                        {tab === 'needsYou' && (['chats', 'agents', 'changes'] as const).map(section => rows[section].length > 0 && (
                            <section className="aw-overview" key={section}><button type="button" onClick={() => onTab(section)}>{copy[TAB_COPY[section]]}</button><Rows rows={rows[section].slice(0, 5)} /></section>
                        ))}
                        {graphMount ? <div ref={graphMount} data-world-graph-panel="" /> : !panel && !placePanel && !placeList
                            ? list.length ? <Rows rows={list} watchingLabel={copy.watch} /> : <p className="aw-empty">{copy[EMPTY_COPY[tab]]}</p> : null}
                    </div>}
                    <div role="separator" tabIndex={0} aria-label={copy.resize} aria-orientation="vertical" className="aw-resizer"
                        aria-valuenow={widths[widthKey] ?? (wide ? 656 : 400)}
                        onPointerDown={event => { event.preventDefault(); event.currentTarget.setPointerCapture(event.pointerId); }}
                        onPointerMove={event => { if (event.currentTarget.hasPointerCapture(event.pointerId) && drawer.current) resize(event.clientX - drawer.current.getBoundingClientRect().left); }}
                        onKeyDown={event => { if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') { event.preventDefault(); resize((drawer.current?.offsetWidth ?? 400) + (event.key === 'ArrowLeft' ? -24 : 24)); } }} />
                </div>
            ) : null}
        </div>
    );
}
