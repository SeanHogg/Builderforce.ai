/**
 * The floating action bar (mockup `.ds-toolbar.actbar`, M:276-279, M:3047-3067): over the picked object (under an agent,
 * so it never covers the figure), its kind's icon and name, then one chip per action that routes here (`barActions`). A
 * toggled chip (Following, Stop, Resume) is `aria-pressed`. Esc lets go of the object; a keyboard pick lands focus on the
 * first chip.
 */

import { useEffect, useRef, type KeyboardEvent } from 'react';
import { Icon } from '@builderforce/design-system/react';
import type { AgentWorldCopy } from '../../viewSpec/agentWorldTypes';
import type { StageBus } from '../anchor/stageBus';
import { ACTIONS, AFFORD, actionIcon, actionLabel, actionOn, barActions, routeOf, type ActionPorts, type Target } from './affordances';
import { clampBar } from './handleLayout';
import { screenOf, useStageFrame } from './project';
import { anchorOf } from './targets';

export interface ActionBarProps {
    bus: StageBus;
    copy: AgentWorldCopy;
    ports: ActionPorts;
    target: Target;
    /** The picked target where it stands this frame. */
    live(): Target | null;
    /** Focus the first chip when the bar opens (a keyboard pick). */
    focusFirst: boolean;
    onClose(): void;
}

/** The bar sits this far above the object's top (px), or this far under an agent's feet. */
const ABOVE = 12, BELOW = 10;

export function ActionBar({ bus, copy, ports, target, live, focusFirst, onClose }: ActionBarProps) {
    const bar = useRef<HTMLDivElement>(null);
    const below = target.source === 'agent';

    useStageFrame(bus, (projector) => {
        const el = bar.current, t = live();
        if (!el) return;
        const at = t ? screenOf(projector, below ? [(t.min[0] + t.max[0]) / 2, t.min[1], (t.min[2] + t.max[2]) / 2] : anchorOf(t)) : null;
        el.hidden = !at;
        if (!at) return;
        el.style.left = `${Math.round(clampBar(at.x, el.offsetWidth / 2, projector.width))}px`;
        el.style.top = `${Math.round(below ? at.y + BELOW : Math.max(el.offsetHeight + 6, at.y - ABOVE))}px`;
    });

    useEffect(() => {
        if (focusFirst) bar.current?.querySelector<HTMLButtonElement>('button')?.focus({ preventScroll: true });
    }, [focusFirst, target.key]);

    const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
        if (e.key !== 'Escape') return;
        e.preventDefault();
        onClose();
    };

    const all = barActions(target, ports);
    // Deleting is never one press from Duplicate: it waits in the collapsed Danger zone at the end of the bar.
    const remove = all.includes('delete') ? routeOf('delete', target, ports) : null;
    const ids = all.filter((id) => id !== 'delete');
    return <div ref={bar} className="aw-actbar" data-below={below || undefined} role="toolbar" aria-label={copy.actionBar}
        data-testid="aw-actbar" data-key={target.key} onKeyDown={onKey}>
        <span className="aw-actbar__name"><Icon name={AFFORD[target.kind].icon} size={13} /><span>{target.name}</span></span>
        {ids.map((id) => {
            const toggles = ACTIONS[id].on !== undefined;
            return <button key={id} type="button" className="aw-btn aw-actbar__chip" data-act={id}
                {...(toggles ? { 'aria-pressed': actionOn(id, target, ports) } : {})}
                onClick={() => routeOf(id, target, ports)?.()}>
                <Icon name={actionIcon(id, target, ports)} size={13} /><span>{actionLabel(id, target, ports, copy)}</span>
            </button>;
        })}
        {ports.openPlace && target.tag?.alsoOpens?.map((also) => <button key={`also:${also.id}`} type="button" className="aw-btn aw-actbar__chip"
            data-act="open" data-also={also.id} onClick={() => ports.openPlace!(also.id)}>
            <Icon name={ACTIONS.open.icon} size={13} /><span>{also.name}</span>
        </button>)}
        {remove ? <details key={`danger:${target.key}`} className="aw-actbar__danger">
            <summary className="aw-btn aw-actbar__chip"><Icon name="warning" size={13} /><span>{copy.dangerZone}</span></summary>
            <button type="button" className="aw-btn aw-actbar__chip aw-actbar__delete" data-act="delete" onClick={remove}>
                <Icon name={ACTIONS.delete.icon} size={13} /><span>{copy.actDelete}</span>
            </button>
        </details> : null}
    </div>;
}
