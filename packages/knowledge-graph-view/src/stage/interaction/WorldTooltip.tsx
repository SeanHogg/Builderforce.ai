/**
 * The hover tooltip (mockup `.ds-tip`, M:236-238, M:4553-4563): the hovered object's name, then its primary verb and
 * "click for its actions" — or, on a piece Design mode can move, "Drag to move" (M:4549). It follows the pointer; for a badge
 * reached with the keyboard it sits by the object's top.
 */

import { useRef } from 'react';
import type { AgentWorldCopy } from '../../viewSpec/agentWorldTypes';
import type { StageBus } from '../anchor/stageBus';
import { verbLabel, type ActionPorts, type Target } from './affordances';
import { screenOf, useStageFrame } from './project';
import { anchorOf } from './targets';

export interface WorldTooltipProps {
    bus: StageBus;
    copy: AgentWorldCopy;
    ports: ActionPorts;
    target: Target;
    /** The pointer in stage px; null ⇒ beside the object (a keyboard focus). */
    pointer(): { x: number; y: number } | null;
}

/** The tip sits this far right and down of the pointer (the mockup's `translate(12px, 12px)`). */
const OFFSET = 12;

export function WorldTooltip({ bus, copy, ports, target, pointer }: WorldTooltipProps) {
    const tip = useRef<HTMLDivElement>(null);
    useStageFrame(bus, (projector) => {
        const el = tip.current;
        if (!el) return;
        const at = pointer() ?? screenOf(projector, anchorOf(target));
        el.hidden = !at;
        if (!at) return;
        el.style.left = `${Math.round(Math.min(at.x + OFFSET, projector.width - el.offsetWidth - 4))}px`;
        el.style.top = `${Math.round(Math.min(at.y + OFFSET, projector.height - el.offsetHeight - 4))}px`;
    });
    return <div ref={tip} className="aw-tip" role="tooltip" data-testid="aw-tip" data-key={target.key}>
        <div className="aw-tip__name">{target.name}</div>
        {/* A piece Design mode can move says so (M:4549); everything else, its primary verb. */}
        <div className="aw-tip__verb">{target.kind === 'furniture' && target.tag?.move ? copy.dragToMove : <><b>{verbLabel(target, ports, copy)}</b> · {copy.handleHint}</>}</div>
    </div>;
}
