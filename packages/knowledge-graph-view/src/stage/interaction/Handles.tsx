/**
 * The handle badges (mockup `.ds-plate.handle`, M:269-273, M:2948-2958): ONE real button per interactive object, projected
 * over it, showing how to use it — its kind's icon and its primary verb (a dot far away, an icon in the middle distance,
 * icon + verb near; decluttered by `fitHandles`). It is in sight only while its object is asked for (`asked`). A click or Enter
 * picks the object (its action bar opens); on the picked object it runs the verb. Tab moves between badges, Esc lets go.
 */

import { useRef, type KeyboardEvent } from 'react';
import { Icon } from '@builderforce/design-system/react';
import type { AgentWorldCopy } from '../../viewSpec/agentWorldTypes';
import { fillTemplate } from '../../template';
import type { StageBus } from '../anchor/stageBus';
import { AFFORD, verbLabel, type ActionPorts, type Target } from './affordances';
import type { GroundUse } from './groundUse';
import { plateHeightOf } from '../world/signs/plateHeights';
import { GRIP_PX, selectedGripSpots } from './gripSpots';
import { fitHandles, gripRects, plateClearance, type HandleSpot } from './handleLayout';
import { screenOf, useStageFrame } from './project';
import { badgeAnchorOf } from './targets';

/** `toggle`: Shift held, or several are being selected: the object joins or leaves the selection instead of opening. */
export type PickHow = 'pointer' | 'key' | 'toggle';

export interface HandlesProps {
    bus: StageBus;
    copy: AgentWorldCopy;
    ports: ActionPorts;
    /** The roster (one badge each). */
    targets: readonly Target[];
    /** The same targets where they stand this frame (agents walk). */
    live(): readonly Target[];
    picked: string | null;
    /** Hovered or focused keys: only these badges are in sight, and their verb shows whenever it fits. */
    asked: ReadonlySet<string>;
    hidden: boolean;
    /** A tool is in hand: the badges let the pointer through, and the picked object keeps its badge because it has no bar. */
    use?: GroundUse | null;
    onPick(t: Target, how: PickHow): void;
    onOver(key: string | null): void;
    onFocusKey(key: string | null): void;
    onClear(): void;
}

/** A verb badge's width before it has been measured (jsdom measures nothing). */
const VERB_WIDTH = 64;

export function handleLabel(t: Target, ports: ActionPorts, copy: AgentWorldCopy): string {
    return fillTemplate(copy.handleLabel, { name: t.name, verb: verbLabel(t, ports, copy) });
}

export function Handles({ bus, copy, ports, targets, live, picked, asked, hidden, use = null, onPick, onOver, onFocusKey, onClear }: HandlesProps) {
    const els = useRef(new Map<string, HTMLButtonElement>());
    const widths = useRef(new Map<string, number>());
    /** A badge's button at its narrowest (px), the same for all: measured once, on the first one drawn without its verb. */
    const side = useRef(0);

    useStageFrame(bus, (projector) => {
        const spots: HandleSpot[] = [];
        if (!hidden) for (const t of live()) {
            if ((t.key === picked && !use) || !els.current.has(t.key)) continue;
            // A place's badge stands on its name plate's anchor, lifted clear of the plate: the chip above, the name under it.
            const at = screenOf(projector, badgeAnchorOf(t));
            if (at) spots.push({ key: t.key, x: at.x, y: at.y, verbWidth: widths.current.get(t.key) ?? VERB_WIDTH, asked: asked.has(t.key),
                ...(t.plate ? { lift: plateClearance(plateHeightOf(bus, t.plate)) } : {}) });
        }
        const grips = selectedGripSpots(bus, projector);
        const placed = new Map(fitHandles(spots, projector, gripRects(grips.at, grips.size), side.current || GRIP_PX).map((p) => [p.key, p]));
        for (const [key, el] of els.current) {
            const p = placed.get(key);
            el.hidden = !p;
            if (!p) continue;
            el.dataset.m = p.mode;
            el.style.left = `${Math.round(p.left)}px`;
            el.style.top = `${Math.round(p.top)}px`;
            if (p.mode === 'verb') {
                const w = (el.firstElementChild as HTMLElement | null)?.offsetWidth;
                if (w) widths.current.set(key, w);
            } else if (!side.current && el.offsetWidth) {
                side.current = el.offsetWidth;
                bus.invalidate();
            }
        }
    });

    const onKey = (e: KeyboardEvent<HTMLButtonElement>, t: Target) => {
        if (e.key === 'Enter') { e.preventDefault(); onPick(t, e.shiftKey ? 'toggle' : 'key'); }
        else if (e.key === 'Escape') { e.preventDefault(); onClear(); }
    };

    return <div className="aw-handles" data-testid="aw-handles" data-ground-use={use ?? undefined}>{targets.map((t) => {
        const label = handleLabel(t, ports, copy);
        return <button key={t.key} type="button" className="aw-handle" data-handle={t.key} data-kind={t.kind} data-m="icon" data-asked={asked.has(t.key) ? '' : undefined} hidden
            aria-label={label} title={label} aria-pressed={picked === t.key}
            ref={(el) => { if (el) els.current.set(t.key, el); else els.current.delete(t.key); }}
            onClick={(e) => onPick(t, e.shiftKey ? 'toggle' : 'pointer')} onKeyDown={(e) => onKey(e, t)}
            onPointerEnter={() => onOver(t.key)} onPointerLeave={() => onOver(null)}
            onFocus={() => onFocusKey(t.key)} onBlur={() => onFocusKey(null)}>
            <i><Icon name={AFFORD[t.kind].icon} size={13} /><span className="v">{verbLabel(t, ports, copy)}</span></i>
        </button>;
    })}</div>;
}
