/** The full views (mockup 686-932): Board, Connect an agent, What's where, Design doc. One component over the FULL_VIEW_UI table; they open in the drawer, wide. */
import { useMemo, useState, type ReactNode } from 'react';
import type { AgentWorldCopy, ConnectHost, FullView } from './agentWorldTypes';
import type { ConsolidationRow } from './consolidationMap';
import { DesignDoc } from './DesignDoc';

export interface FullViewContext {
    copy: AgentWorldCopy;
    board: ReactNode;
    connectHosts: readonly ConnectHost[];
    onConnect: ((id: string) => void) | undefined;
    consolidation: readonly ConsolidationRow[];
    /** Go to a row's place (the mockup's goTo target). */
    onGo: (target: string) => void;
}

function Connect({ ctx }: { ctx: FullViewContext }) {
    return (
        <div className="aw-doc">
            <p className="lead">{ctx.copy.connectLead}</p>
            <div className="aw-hosts">{ctx.connectHosts.map(host => (
                <div key={host.id} className="aw-host">
                    <div className="aw-host__head"><b>{ctx.copy[host.titleKey]}</b><span className="ds-chip">{ctx.copy[host.tagKey]}</span>
                        {host.connectable ? <button type="button" className="ds-btn sm" data-testid={`agent-world-connect-${host.id}`} disabled={!ctx.onConnect}
                            onClick={() => ctx.onConnect?.(host.id)}>{ctx.copy.connect}</button> : null}</div>
                    <p>{ctx.copy[host.detailKey]}</p>
                </div>
            ))}</div>
        </div>
    );
}

function WhatsWhere({ ctx }: { ctx: FullViewContext }) {
    const [query, setQuery] = useState('');
    const needle = query.trim().toLocaleLowerCase();
    // Client-side over the static map: no I/O.
    const rows = useMemo(() => needle ? ctx.consolidation.filter(row => [row.was, row.name, row.now, row.note].some(text => text.toLocaleLowerCase().includes(needle))) : ctx.consolidation,
        [ctx.consolidation, needle]);
    return (
        <div className="aw-doc">
            <p className="lead">{ctx.copy.whatsWhereLead}</p>
            <input className="aw-field" type="search" value={query} onChange={event => setQuery(event.target.value)}
                placeholder={ctx.copy.whatsWhereSearch} aria-label={ctx.copy.whatsWhereSearch} data-testid="agent-world-whats-search" />
            <table className="aw-whats">
                <thead><tr><th>{ctx.copy.whatsWhereWas}</th><th>{ctx.copy.whatsWhereNow}</th></tr></thead>
                <tbody>{rows.map((row, i) => (
                    <tr key={row.section + ':' + i} data-testid="agent-world-whats-row">
                        <td><small>{row.was}</small> {row.name}</td>
                        <td>{row.go ? <button type="button" className="aw-link" onClick={() => ctx.onGo(row.go!)}>{row.now}</button> : row.now}{row.note ? <small> {row.note}</small> : null}</td>
                    </tr>
                ))}</tbody>
            </table>
        </div>
    );
}

export const FULL_VIEW_UI: Record<FullView, { titleKey: keyof AgentWorldCopy; render(ctx: FullViewContext): ReactNode }> = {
    board: { titleKey: 'board', render: ctx => ctx.board ?? <p className="aw-empty">{ctx.copy.emptyPlaces}</p> },
    connect: { titleKey: 'connectAgent', render: ctx => <Connect ctx={ctx} /> },
    whatsWhere: { titleKey: 'whatsWhere', render: ctx => <WhatsWhere ctx={ctx} /> },
    designDoc: { titleKey: 'designDoc', render: () => <DesignDoc /> },
};

export function FullViews({ view, ctx, onBack }: { view: FullView; ctx: FullViewContext; onBack: () => void }) {
    const ui = FULL_VIEW_UI[view];
    return (
        <section className="aw-fullview" aria-label={ctx.copy[ui.titleKey]} data-testid={`agent-world-full-${view}`}>
            <div className="aw-fullview__head"><h2>{ctx.copy[ui.titleKey]}</h2>
                <button type="button" className="ds-btn" data-testid="agent-world-full-back" onClick={onBack}>{ctx.copy.close}</button></div>
            <div className="aw-fullview__body">{ui.render(ctx)}</div>
        </section>
    );
}
