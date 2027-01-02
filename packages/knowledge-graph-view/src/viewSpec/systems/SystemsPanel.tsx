/**
 * The Systems on the ground as a list, in the World's left panel: each one flown to and selected whole, its objects under it, then the
 * independent objects. The find box keeps the objects whose name holds what is typed, under the System they are in.
 */
import { useMemo, useRef, type RefObject } from 'react';
import { Icon } from '@builderforce/design-system/react';
import { boundsOf } from '../../stage/world/field/placedSlots';
import { fillTemplate } from '../../template';
import type { AgentWorldCopy } from '../agentWorldCopyTypes';
import type { AgentWorldRow } from '../agentWorldTypes';
import type { WorldEditing } from '../worldEditing';
import type { Flight } from './useFlight';
import { SystemNameForm } from './SystemNameForm';
import { useSystemsDraft, type SystemsDraft } from './useSystemsDraft';
import { systemNameOf, systemsOf } from './worldSystems';
import './groundTools.css';

export interface SystemsPanelProps {
    copy: AgentWorldCopy;
    places: readonly AgentWorldRow[];
    editing: WorldEditing;
    /** Absent ⇒ no camera can fly: the list still selects. */
    fly: Flight | undefined;
    /** Where what is typed stays while the panel is away. */
    kept?: RefObject<SystemsDraft>;
}

interface Group {
    /** Null ⇒ the independent objects. */
    system: { id: string; name: string; ids: readonly string[]; /** The object a new name is stored on. */ carrier: string } | null;
    rows: readonly AgentWorldRow[];
}

export function SystemsPanel({ copy, places, editing, fly, kept }: SystemsPanelProps) {
    const [{ query, renaming }, change] = useSystemsDraft(kept);
    const objects = useMemo(() => new Map(places.flatMap((row) => (row.object ? [[row.id, row] as const] : []))), [places]);
    const { edges } = editing;
    const groups = useMemo<Group[]>(() => {
        const asked = query.trim().toLocaleLowerCase();
        const fits = (title: string) => title.toLocaleLowerCase().includes(asked);
        const rowsOf = (ids: readonly string[], all: boolean) => ids.flatMap((id) => { const row = objects.get(id); return row && (all || fits(row.title)) ? [row] : []; });
        const { systems, independent } = systemsOf(places, edges);
        return [
            ...systems.map(({ id, ids }): Group => {
                const { carrier, given } = systemNameOf(ids, objects);
                const name = given ?? fillTemplate(copy.systemNamed, { name: objects.get(id)?.title });
                return { system: { id, name, ids, carrier }, rows: rowsOf(ids, fits(name)) };
            }),
            { system: null, rows: rowsOf(independent, false) },
        ].filter(({ rows }) => rows.length > 0);
    }, [copy.systemNamed, edges, objects, places, query]);
    const selected = useMemo(() => new Set(editing.selected), [editing.selected]);

    /** The Rename button of the System being renamed. */
    const opener = useRef<HTMLButtonElement>(null);
    const { nameSystem } = editing;
    // The field goes, so the keyboard is back at the button that opened it.
    const stopRenaming = () => { change({ renaming: null }); opener.current?.focus(); };

    const flyTo = (ids: readonly string[]) => {
        const ground = boundsOf(ids.flatMap((id) => objects.get(id)?.object ?? []));
        if (ground) fly?.(ground);
    };
    if (!objects.size) return <p className="aw-empty">{copy.emptySystems}</p>;
    return <div className="aw-systems" data-testid="agent-world-systems">
        <input type="search" value={query} onChange={(event) => change({ query: event.target.value })} aria-label={copy.systemsFind} placeholder={copy.systemsFind} />
        {groups.length ? groups.map(({ system, rows }) => <section key={system?.id ?? ''} aria-label={system?.name ?? copy.systemsIndependent} data-system={system?.id}>
            <header>
                {system && fly ? <button type="button" className="aw-systems__name" title={fillTemplate(copy.groundFly, { name: system.name })} onClick={() => flyTo(system.ids)}>
                    <b>{system.name}</b><small>{fillTemplate(copy.sessionObjects, { n: system.ids.length })}</small><Icon name="arrow-up-right" size={12} />
                </button> : <h3 className="aw-systems__name"><b>{system?.name ?? copy.systemsIndependent}</b><small>{fillTemplate(copy.sessionObjects, { n: system?.ids.length ?? rows.length })}</small></h3>}
                {system && nameSystem ? <button type="button" ref={renaming?.system === system.id ? opener : null} className="ds-btn sm" aria-expanded={renaming?.system === system.id} aria-label={fillTemplate(copy.systemRenameOf, { name: system.name })}
                    onClick={() => change({ renaming: renaming?.system === system.id ? null : { system: system.id, name: null } })}>{copy.systemRename}</button> : null}
                {system ? <button type="button" className="ds-btn sm" aria-label={fillTemplate(copy.systemSelect, { name: system.name })}
                    onClick={() => editing.select(system.ids, 'only')}>{copy.systemSelectAll}</button> : null}
            </header>
            {system && nameSystem && renaming?.system === system.id ? <SystemNameForm copy={copy} name={system.name} draft={renaming.name} onDraft={(name) => change({ renaming: { system: system.id, name } })}
                onSave={(name) => nameSystem(system.carrier, name)} onClose={stopRenaming} /> : null}
            <ul>{rows.map((row) => <li key={row.id}>
                <button type="button" className="aw-systems__row" data-object-row={row.id} aria-pressed={selected.has(row.id)} title={fly && fillTemplate(copy.groundFly, { name: row.title })}
                    onClick={() => { editing.select([row.id], 'only'); flyTo([row.id]); }}>{row.title}</button>
            </li>)}</ul>
        </section>) : <p className="aw-empty" role="status">{copy.systemsNone}</p>}
    </div>;
}
