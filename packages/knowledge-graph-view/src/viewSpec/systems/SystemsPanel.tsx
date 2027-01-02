/**
 * The Systems on the ground as a list, in the World's left panel: each one flown to and selected whole, its objects under it, then the
 * independent objects. The find box keeps the objects whose name holds what is typed, under the System they are in.
 */
import { useMemo, useState } from 'react';
import { Icon } from '@builderforce/design-system/react';
import { boundsOf } from '../../stage/world/field/placedSlots';
import { fillTemplate } from '../../template';
import type { AgentWorldCopy } from '../agentWorldCopyTypes';
import type { AgentWorldRow } from '../agentWorldTypes';
import type { WorldEditing } from '../worldEditing';
import type { Flight } from './useFlight';
import { systemsOf } from './worldSystems';
import './groundTools.css';

export interface SystemsPanelProps {
    copy: AgentWorldCopy;
    places: readonly AgentWorldRow[];
    editing: WorldEditing;
    /** Absent ⇒ no camera can fly: the list still selects. */
    fly: Flight | undefined;
}

interface Group {
    /** Null ⇒ the independent objects. */
    system: { id: string; name: string; ids: readonly string[] } | null;
    rows: readonly AgentWorldRow[];
}

export function SystemsPanel({ copy, places, editing, fly }: SystemsPanelProps) {
    const [query, setQuery] = useState('');
    const objects = useMemo(() => new Map(places.flatMap((row) => (row.object ? [[row.id, row] as const] : []))), [places]);
    const { edges } = editing;
    const groups = useMemo<Group[]>(() => {
        const asked = query.trim().toLocaleLowerCase();
        const fits = (title: string) => title.toLocaleLowerCase().includes(asked);
        const rowsOf = (ids: readonly string[], all: boolean) => ids.flatMap((id) => { const row = objects.get(id); return row && (all || fits(row.title)) ? [row] : []; });
        const { systems, independent } = systemsOf(places, edges);
        return [
            ...systems.map(({ id, ids }): Group => {
                const name = fillTemplate(copy.systemNamed, { name: objects.get(id)?.title });
                return { system: { id, name, ids }, rows: rowsOf(ids, fits(name)) };
            }),
            { system: null, rows: rowsOf(independent, false) },
        ].filter(({ rows }) => rows.length > 0);
    }, [copy.systemNamed, edges, objects, places, query]);
    const selected = useMemo(() => new Set(editing.selected), [editing.selected]);

    const flyTo = (ids: readonly string[]) => {
        const ground = boundsOf(ids.flatMap((id) => objects.get(id)?.object ?? []));
        if (ground) fly?.(ground);
    };
    if (!objects.size) return <p className="aw-empty">{copy.emptySystems}</p>;
    return <div className="aw-systems" data-testid="agent-world-systems">
        <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} aria-label={copy.systemsFind} placeholder={copy.systemsFind} />
        {groups.length ? groups.map(({ system, rows }) => <section key={system?.id ?? ''} aria-label={system?.name ?? copy.systemsIndependent} data-system={system?.id}>
            <header>
                {system && fly ? <button type="button" className="aw-systems__name" title={fillTemplate(copy.groundFly, { name: system.name })} onClick={() => flyTo(system.ids)}>
                    <b>{system.name}</b><small>{fillTemplate(copy.sessionObjects, { n: system.ids.length })}</small><Icon name="arrow-up-right" size={12} />
                </button> : <h3 className="aw-systems__name"><b>{system?.name ?? copy.systemsIndependent}</b><small>{fillTemplate(copy.sessionObjects, { n: system?.ids.length ?? rows.length })}</small></h3>}
                {system ? <button type="button" className="ds-btn sm" aria-label={fillTemplate(copy.systemSelect, { name: system.name })}
                    onClick={() => editing.select(system.ids, 'only')}>{copy.systemSelectAll}</button> : null}
            </header>
            <ul>{rows.map((row) => <li key={row.id}>
                <button type="button" className="aw-systems__row" data-object-row={row.id} aria-pressed={selected.has(row.id)} title={fly && fillTemplate(copy.groundFly, { name: row.title })}
                    onClick={() => { editing.select([row.id], 'only'); flyTo([row.id]); }}>{row.title}</button>
            </li>)}</ul>
        </section>) : <p className="aw-empty" role="status">{copy.systemsNone}</p>}
    </div>;
}
