/**
 * The floating action bar (mockup `.ds-toolbar.actbar`, M:276-279, M:3047-3067): over the picked object (under an agent,
 * so it never covers the figure), its kind's icon and name, then one icon per action that routes here (`barActions`), its
 * words shown while it is pointed at, focused or on. A toggled action (Following, Stop, Resume) is `aria-pressed`. Esc lets
 * go of the object; a keyboard pick lands focus on the first action. It keeps clear of the object's own grips (`placeBar`), and
 * to the part of the stage that the open panel, the zoom rail, the top bar and the host's bars at the foot leave (`useStageCover`).
 */

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type RefObject } from 'react';
import { Icon, IconBar, IconBarDanger, type IconBarItem } from '@builderforce/design-system/react';
import type { AgentWorldCopy } from '../../viewSpec/agentWorldTypes';
import type { StageBus } from '../anchor/stageBus';
import { ACTIONS, AFFORD, actionIcon, actionLabel, actionOn, barActions, routeOf, type ActionPorts, type Target } from './affordances';
import { sizeWatch } from '../sizeWatch';
import { SignSizes, type SignSize } from '../world/signs/signFrame';
import { focusBadge } from './badgeFocus';
import { useDrawerCover } from './drawerCover';
import { gripSpotsOf, NONE, type GripSpots } from './gripSpots';
import { BAR_SPARE_PX, freeStageAt, placeBar } from './handleLayout';
import { screenOf, useStageFrame } from './project';
import { useStageCover, type StageCover } from './stageCover';
import { anchorOf } from './targets';

export interface ActionBarProps {
    bus: StageBus;
    copy: AgentWorldCopy;
    ports: ActionPorts;
    target: Target;
    /** The picked target where it stands this frame. */
    live(): Target | null;
    /** Focus the first action when the bar opens (a keyboard pick). */
    focusFirst: boolean;
    onClose(): void;
}

/** The bar sits this far above the object's top (px), or this far under an agent's feet. */
const ABOVE = 12, BELOW = 10;
const SPARE = { '--aw-bar-spare': `${BAR_SPARE_PX}px` } as CSSProperties;

/** What the bar was last placed from: a frame in which none of it changed writes nothing. */
interface Placed { x: number; y: number; size: SignSize; left: number; width: number; height: number; grips: GripSpots; covers: StageCover }

/** The bar's size, measured after a commit and when it changes (an action's words opening), never per frame. */
function useBarSize(bus: StageBus, bar: RefObject<HTMLElement | null>): SignSizes {
    const [sizes] = useState(() => new SignSizes());
    useLayoutEffect(() => { if (bar.current) sizes.refresh([bar.current]); });
    useLayoutEffect(() => {
        const watch = sizeWatch((changed) => { for (const el of changed) sizes.invalidate(el); bus.invalidate(); });
        if (bar.current) watch.watch([bar.current]);
        return () => watch.stop();
    }, [bus, bar, sizes]);
    return sizes;
}

/** A panel leaves the bar no room: a focus on the stage's controls goes to the object's badge or the stage, one in the panel stays. */
function passFocusOn(el: HTMLElement, key: string): void {
    const held = el.ownerDocument.activeElement;
    // Let go of first: a control just hidden still counts as focused until the next paint.
    if (held instanceof HTMLElement && held.closest('.aw-interaction')) held.blur();
    focusBadge(el, key, true);
}

export function ActionBar({ bus, copy, ports, target, live, focusFirst, onClose }: ActionBarProps) {
    const bar = useRef<HTMLDivElement>(null);
    const below = target.source === 'agent';
    const covered = useDrawerCover(bus, bar);
    const sizes = useBarSize(bus, bar);
    const coversOf = useStageCover(bus, () => bar.current?.parentElement ?? null);
    const placed = useRef<Placed | null>(null);

    useStageFrame(bus, (projector) => {
        const el = bar.current, t = live();
        if (!el) return;
        const at = t ? screenOf(projector, below ? [(t.min[0] + t.max[0]) / 2, t.min[1], (t.min[2] + t.max[2]) / 2] : anchorOf(t)) : null;
        const left = covered.current, away = !at || left === null;
        // What changed while it was hidden was not seen.
        if (!away && el.hidden) sizes.invalidate(el);
        if (left === null && el.contains(el.ownerDocument.activeElement)) passFocusOn(el, target.key);
        el.hidden = away;
        if (!at || !t || left === null) return;
        const size = sizes.get(el), { width, height } = projector, covers = coversOf(projector);
        const grips = below ? NONE : gripSpotsOf(bus, t.key, projector), was = placed.current;
        if (was && was.x === at.x && was.y === at.y && was.size === size && was.left === left && was.width === width && was.height === height && was.grips === grips && was.covers === covers) return;
        placed.current = { x: at.x, y: at.y, size, left, width, height, grips, covers };
        // Under an agent the bar hangs from its point, elsewhere it stands on it.
        const hang = below ? size.height : 0;
        const spot = placeBar({ x: at.x, y: below ? at.y + BELOW + hang : at.y - ABOVE }, size, freeStageAt(at.x, size.width, { width, height, left }, covers), grips.at, grips.size);
        el.style.left = `${Math.round(spot.left)}px`;
        el.style.top = `${Math.round(spot.bottom - hang)}px`;
    });

    useEffect(() => {
        if (!focusFirst || !bar.current) return;
        if (covered.current === null) passFocusOn(bar.current, target.key);
        else bar.current.querySelector<HTMLButtonElement>('button')?.focus({ preventScroll: true });
    }, [covered, focusFirst, target.key]);

    const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
        if (e.key !== 'Escape') return;
        e.preventDefault();
        onClose();
    };

    const all = barActions(target, ports);
    // Deleting is never one press from Duplicate: it waits in the collapsed Danger zone at the end of the bar.
    const remove = all.includes('delete') ? routeOf('delete', target, ports) : null;
    const items: IconBarItem[] = all.filter((id) => id !== 'delete').map((id) => ({
        id, label: actionLabel(id, target, ports, copy), icon: actionIcon(id, target, ports), data: { 'data-act': id },
        pressed: ACTIONS[id].on ? actionOn(id, target, ports) : undefined, run: () => routeOf(id, target, ports)?.(),
    }));
    // Further places the object stands for: the same icon as Open, so the row keeps their names in sight.
    if (ports.openPlace) for (const also of target.tag?.alsoOpens ?? []) items.push({
        id: `also:${also.id}`, label: also.name, icon: ACTIONS.open.icon, data: { 'data-act': 'open', 'data-also': also.id }, run: () => ports.openPlace?.(also.id),
    });
    return <div ref={bar} className="aw-actbar" style={SPARE} data-below={below || undefined} role="group" aria-label={target.name}
        data-testid="aw-actbar" data-key={target.key} onKeyDown={onKey}>
        <span className="aw-actbar__name"><Icon name={AFFORD[target.kind].icon} size={13} /><span>{target.name}</span></span>
        {items.length ? <IconBar mode="actions" label={copy.actionBar} value={null} items={items} /> : null}
        {remove ? <IconBarDanger key={`danger:${target.key}`} label={copy.dangerZone}
            items={[{ id: 'delete', label: copy.actDelete, icon: ACTIONS.delete.icon, data: { 'data-act': 'delete' }, run: remove }]} /> : null}
    </div>;
}
