import { useEffect, useState } from 'react';
import { ROOM_BINDING_KINDS, type RoomBindingKind, type RoomPieceBinding } from '@builderforce/creation-canvas-contract';
import type { RoomBindingLists, RoomDesignerLabels, RoomDesignerPorts } from './roomDesignerTypes';

/** The host's people, agents, meetings and sessions, as long as a piece is picked. */
function useBindingLists(load: RoomDesignerPorts['bindings']): RoomBindingLists | 'loading' | 'failed' {
    const [lists, setLists] = useState<RoomBindingLists | 'loading' | 'failed'>('loading');
    useEffect(() => {
        if (!load) return undefined;
        let live = true;
        setLists('loading');
        load().then((found) => { if (live) setLists(found); }, (error: unknown) => {
            console.error('[room] the lists a piece can belong to could not be loaded', error);
            if (live) setLists('failed');
        });
        return () => { live = false; };
    }, [load]);
    return lists;
}

const NOBODY = '';
const valueOf = ({ kind, id }: RoomPieceBinding): string => `${kind}:${id}`;
const bindingOf = (value: string): RoomPieceBinding | undefined => {
    const at = value.indexOf(':');
    return at < 0 ? undefined : { kind: value.slice(0, at) as RoomBindingKind, id: value.slice(at + 1) };
};

/** Whom the piece belongs to: a person's or an agent's desk, a meeting's or a session's room. They stand there in the World. */
export function PieceBindingField({ binding, disabled, load, labels, onCommit }: {
    binding: RoomPieceBinding | undefined;
    disabled: boolean;
    load: NonNullable<RoomDesignerPorts['bindings']>;
    labels: RoomDesignerLabels;
    onCommit(binding: RoomPieceBinding | undefined): void;
}) {
    const lists = useBindingLists(load);
    const choices: RoomBindingLists['choices'] = typeof lists === 'string' ? {} : lists.choices;
    // Somebody who left, or a list that did not load: the piece still says it is taken, and by what kind.
    const unknown = binding && !choices[binding.kind]?.some(({ id }) => id === binding.id) ? binding : undefined;
    return <>
        <label className="aw-rd-field"><span>{labels.belongsTo}</span>
            <select value={binding ? valueOf(binding) : NOBODY} disabled={disabled} onChange={(event) => onCommit(bindingOf(event.target.value))}>
                <option value={NOBODY}>{labels.belongsToNobody}</option>
                {unknown && <option value={valueOf(unknown)}>{lists === 'loading' ? labels.bindingsLoading : `${labels.bindingKind[unknown.kind]}: ${labels.belongsToUnknown}`}</option>}
                {ROOM_BINDING_KINDS.map((kind) => {
                    const list = choices[kind] ?? [];
                    return list.length > 0 && <optgroup key={kind} label={labels.bindingKind[kind]}>
                        {list.map(({ id, name }) => <option key={id} value={valueOf({ kind, id })}>{name}</option>)}
                    </optgroup>;
                })}
            </select></label>
        {lists === 'loading' && <p className="aw-rd-hint" role="status">{labels.bindingsLoading}</p>}
        {(lists === 'failed' || (typeof lists === 'object' && lists.incomplete)) && <p className="aw-rd-error" role="alert">{labels.bindingsFailed}</p>}
    </>;
}
