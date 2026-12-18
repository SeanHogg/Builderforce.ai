import { Icon, type IconName } from '@builderforce/design-system/react';
import type { ReactNode } from 'react';
export { clampDrawerWidth, readDrawerWidths } from './WorldSidePanel';
import type { AgentWorldCopy, AgentWorldRow, AgentWorldTab } from './agentWorldTypes';
import { AGENT_WORLD_TABS } from './agentWorldTypes';
import './objectPanel.css';

const TAB_COPY: Record<AgentWorldTab, keyof AgentWorldCopy> = {
    needsYou: 'tabNeedsYou',
    chats: 'tabChats',
    agents: 'tabAgents',
    selected: 'tabSelected',
    reviews: 'tabReviews',
    changes: 'tabChanges',
    editor: 'tabEditor',
};

const TAB_ICONS: Record<AgentWorldTab, IconName> = {
    needsYou: 'alert', chats: 'message', agents: 'people', selected: 'cursor', reviews: 'code', changes: 'activity', editor: 'code',
};

const EMPTY_COPY: Record<AgentWorldTab, keyof AgentWorldCopy> = {
    needsYou: 'emptyNeedsYou',
    chats: 'emptyChats',
    agents: 'emptyAgents',
    selected: 'emptySelected',
    reviews: 'emptyReviews',
    changes: 'emptyChanges',
    editor: 'emptyEditor',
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
    copy, tab, onClose, onTab, rows, selected, panels, graphMount, needsCount, override,
}: {
    copy: AgentWorldCopy;
    tab: AgentWorldTab;
    onClose: () => void;
    onTab: (tab: AgentWorldTab) => void;
    rows: Record<AgentWorldTab, readonly AgentWorldRow[]>;
    selected: AgentWorldRow | null;
    panels?: Partial<Record<AgentWorldTab, ReactNode>>;
    graphMount?: ((element: HTMLDivElement | null) => void) | undefined;
    /** The count chip on Needs you (mockup: `.ds-chip.count`). */
    needsCount?: number;
    /** A full view temporarily replaces the menu tab body. */
    override?: ReactNode;
}) {
    const panel = panels?.[tab];
    const list = tab === 'selected' ? (selected ? [selected] : []) : rows[tab];
    return <>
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
                        <button type="button" className="aw-chevron aw-close" aria-expanded={true} aria-label={copy.closePanel} data-testid="agent-world-close" onClick={onClose}>
                            <Icon name="chevron-left" size={14} />
                        </button>
                    </div>
                    {override ? <div className="aw-drawer__panel">{override}</div> : <div className="aw-drawer__panel" role="tabpanel"
                        aria-labelledby={`aw-tab-${tab}`}>
                        {panel}
                        {tab === 'needsYou' && (['chats', 'agents', 'changes'] as const).map(section => rows[section].length > 0 && (
                            <section className="aw-overview" key={section}><button type="button" onClick={() => onTab(section)}>{copy[TAB_COPY[section]]}</button><Rows rows={rows[section].slice(0, 5)} /></section>
                        ))}
                        {graphMount ? <div ref={graphMount} data-world-graph-panel="" /> : !panel
                            ? list?.length ? <Rows rows={list} watchingLabel={copy.watch} /> : <p className="aw-empty">{copy[EMPTY_COPY[tab]]}</p> : null}
                    </div>}
    </>;
}
