import type { ReactNode } from 'react';
import type { AgentWorldCopy, AgentWorldRow, AgentWorldTab, PlaceTab } from './agentWorldTypes';
import { AGENT_WORLD_TABS, PLACE_TABS } from './agentWorldTypes';

const TAB_COPY: Record<AgentWorldTab, keyof AgentWorldCopy> = {
    needsYou: 'tabNeedsYou',
    chats: 'tabChats',
    agents: 'tabAgents',
    selected: 'tabSelected',
    reviews: 'tabReviews',
    changes: 'tabChanges',
    places: 'tabPlaces',
};

const EMPTY_COPY: Record<AgentWorldTab, keyof AgentWorldCopy> = {
    needsYou: 'emptyNeedsYou',
    chats: 'emptyChats',
    agents: 'emptyAgents',
    selected: 'emptySelected',
    reviews: 'emptyReviews',
    changes: 'emptyChanges',
    places: 'emptyPlaces',
};

const PLACE_COPY: Record<PlaceTab, keyof AgentWorldCopy> = {
    room: 'placeRoom',
    tests: 'placeTests',
    patterns: 'placePatterns',
    api: 'placeApi',
    domains: 'placeDomains',
    fix: 'placeFix',
    simulate: 'placeSimulate',
    app: 'placeApp',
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
    copy, open, tab, onToggle, onClose, onTab, rows, selected, panels, placeTab, onPlaceTab, onPlace, placePanel, wide, graphMount,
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
}) {
    const panel = panels?.[tab];
    const list = tab === 'selected' ? (selected ? [selected] : []) : rows[tab];
    const placeList = tab === 'places' && list.length > 0;
    return (
        <div className="aw-drawer" data-open={open} data-wide={wide || undefined} data-testid="agent-world-drawer">
            <button
                type="button"
                className="aw-chevron"
                aria-expanded={open}
                aria-label={open ? copy.closePanel : copy.openPanel}
                data-testid="agent-world-chevron"
                onClick={onToggle}
            >
                {open ? '‹' : '›'}
            </button>
            {open ? (
                <div className="aw-drawer__body">
                    <div className="aw-drawer__head">
                        <div className="aw-tabs" role="tablist" aria-label={copy.aria}>
                            {AGENT_WORLD_TABS.map((id) => (
                                <button
                                    key={id}
                                    type="button"
                                    className="aw-tab"
                                    role="tab"
                                    id={`aw-tab-${id}`}
                                    aria-selected={tab === id}
                                    data-testid={`agent-world-tab-${id}`}
                                    onClick={() => onTab(id)}
                                >
                                    {copy[TAB_COPY[id]]}
                                </button>
                            ))}
                        </div>
                        <button type="button" className="aw-btn aw-close" aria-label={copy.close} data-testid="agent-world-close" onClick={onClose}>
                            {copy.close}
                        </button>
                    </div>
                    <div className="aw-drawer__panel" role="tabpanel" aria-labelledby={`aw-tab-${tab}`}>
                        {tab === 'places' ? (
                            <div className="aw-tabs aw-place-tabs" role="tablist" aria-label={copy.tabPlaces}>
                                {PLACE_TABS.map((id) => (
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
                        {graphMount ? <div ref={graphMount} data-world-graph-panel="" /> : !panel && !placePanel && !placeList
                            ? list.length ? <Rows rows={list} watchingLabel={copy.watch} /> : <p className="aw-empty">{copy[EMPTY_COPY[tab]]}</p> : null}
                    </div>
                </div>
            ) : null}
        </div>
    );
}
