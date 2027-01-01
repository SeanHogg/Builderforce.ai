import { Icon, IconBar, type IconName } from '@builderforce/design-system/react';
import type { ReactNode } from 'react';
export { clampDrawerWidth, readDrawerWidths } from './WorldSidePanel';
import type { AgentWorldCopy, AgentWorldRow, AgentWorldTab } from './agentWorldTypes';
import { AGENT_WORLD_TABS } from './agentWorldTypes';
import './objectPanel.css';

const TAB_COPY: Record<AgentWorldTab, keyof AgentWorldCopy> = {
    needsYou: 'tabNeedsYou',
    sessions: 'tabSessions',
    chats: 'tabChats',
    agents: 'tabAgents',
    selected: 'tabSelected',
    reviews: 'tabReviews',
    changes: 'tabChanges',
    editor: 'tabEditor',
};

const TAB_ICONS: Record<AgentWorldTab, IconName> = {
    needsYou: 'alert', sessions: 'minimap', chats: 'message', agents: 'people', selected: 'cursor', reviews: 'review', changes: 'activity', editor: 'code',
};

const EMPTY_COPY: Record<AgentWorldTab, keyof AgentWorldCopy> = {
    needsYou: 'emptyNeedsYou',
    sessions: 'emptySessions',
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
                        <IconBar className="aw-tabs" label={copy.aria} value={tab} onPick={(id) => onTab(id as AgentWorldTab)}
                            items={AGENT_WORLD_TABS.filter(id => id !== 'editor' && id !== 'sessions' || panels?.[id]).map((id) => ({
                                id, label: copy[TAB_COPY[id]], name: copy[TAB_COPY[id]], icon: TAB_ICONS[id], domId: `aw-tab-${id}`, data: { 'data-testid': `agent-world-tab-${id}` },
                                badge: id === 'needsYou' && needsCount ? <span className="ds-chip count" data-testid="agent-world-needs-count">{needsCount}</span> : undefined,
                            }))} />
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
