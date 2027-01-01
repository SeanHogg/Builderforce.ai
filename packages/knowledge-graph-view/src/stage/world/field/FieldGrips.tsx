/**
 * The grips of the field's objects, in the layer's own overlay root: move (bottom left), resize (bottom right, and every other
 * edge and corner of an object resized from all its sides) and one connect handle per way out (right side), on what is selected;
 * in Design every object that can move shows its move grip. Each is a real button: a drag moves, sizes or connects, and so do the
 * arrow keys and Enter.
 */

import { useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { Icon, type IconName } from '@builderforce/design-system/react';
import type { Projector } from '@builderforce/stage3d/kit';
import { fillTemplate } from '../../../template';
import type { AgentWorldCopy } from '../../../viewSpec/agentWorldTypes';
import type { StageBus } from '../../anchor/stageBus';
import { useFocusKept } from '../../interaction/badgeFocus';
import { publishGripSpots, type GripSpots } from '../../interaction/gripSpots';
import { useStageFrame } from '../../interaction/project';
import type { FieldObject, FieldObjects } from './fieldObjects';
import { SignSizes } from '../signs/signFrame';
import { previewRect, type FieldPreview, type FieldPreviewState } from './fieldPreview';
import { roomForGrips, screenBoxOf, sidePointsOf, type ScreenBox } from './fieldScreen';
import { sidesOf, type ResizeSide } from './resizeSides';

type GripKind = 'move' | 'resize' | 'connect';

interface Grip { key: string; kind: GripKind; object: FieldObject; label: string; icon: IconName; outlet?: string; side?: ResizeSide; slot: number; of: number }

export interface FieldGripPorts {
    /** A press on a grip starts its drag. */
    onMove(e: ReactPointerEvent<HTMLElement>, id: string): void;
    onResize(e: ReactPointerEvent<HTMLElement>, object: FieldObject, side: ResizeSide): void;
    onConnect(e: ReactPointerEvent<HTMLElement>, id: string, outlet?: string): void;
    /** Arrow keys, design units. */
    onNudge(id: string, dx: number, dz: number): void;
    onGrow(object: FieldObject, side: ResizeSide, dx: number, dz: number): void;
    /** The resize grip of a put-away object. */
    onExpand(id: string): void;
    onArm(id: string, outlet?: string): void;
}

/** An object narrower than this on the screen shows its Design grip only when it is selected. */
const DESIGN_MIN_PX = 40;
/** A grip's side until one has been measured. */
const GRIP_PX = 32;
const STEP = 0.3, BIG_STEP = 1.5;
const ARROWS: Readonly<Record<string, readonly [number, number]>> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
const ARROW_KEYS = Object.keys(ARROWS).join(' ');

type GripCopy = Pick<AgentWorldCopy, 'gripLabel' | 'resizeLabel' | 'resizeSideLabel' | 'expandToResize' | 'connectLabel' | 'connectOutletLabel'> & Partial<AgentWorldCopy>;

/** Which grips stand where: pure, so what a locked, a resizable, a put-away and a deciding object offer is one rule. */
export function gripsOf(objects: FieldObjects, selected: readonly string[], designing: boolean, copy: GripCopy): Grip[] {
    const grips: Grip[] = [];
    for (const id of designing ? new Set([...selected, ...objects.keys()]) : selected) {
        const object = objects.get(id);
        if (!object || object.at.locked) continue;
        const name = object.row.title;
        grips.push({ key: `move:${id}`, kind: 'move', object, icon: 'move', label: fillTemplate(copy.gripLabel, { name }), slot: 0, of: 1 });
        if (selected.length !== 1 || selected[0] !== id) continue;
        for (const side of sidesOf(object.at)) {
            const label = object.at.collapsed ? copy.expandToResize : side.name ? copy.resizeSideLabel : copy.resizeLabel;
            grips.push({ key: `resize:${id}:${side.id}`, kind: 'resize', object, icon: 'maximize', side, slot: 0, of: 1,
                label: fillTemplate(label, { name, side: side.name ? copy[side.name] : undefined }) });
        }
        const outlets = object.at.outlets?.length ? object.at.outlets : [undefined];
        outlets.forEach((outlet, slot) => grips.push({ key: `connect:${id}:${outlet?.id ?? ''}`, kind: 'connect', object, icon: 'link', slot, of: outlets.length,
            ...(outlet ? { outlet: outlet.id } : {}),
            label: outlet ? fillTemplate(copy.connectOutletLabel, { name, outlet: outlet.name }) : fillTemplate(copy.connectLabel, { name }) }));
    }
    return grips;
}

/** The grips as last placed, and what they were placed from. */
interface Placed { view: string; grips: readonly Grip[]; state: FieldPreviewState; spots: GripSpots }

/** Where a grip stands on the screen; null while it has no place there. */
function gripPoint(projector: Projector, grip: Grip, box: ScreenBox, size: number, rect: Parameters<typeof sidePointsOf>[1]): { x: number; y: number } | null {
    if (grip.object.at.resizable?.allSides) {
        // Its corners and edges are all handles: what moves and connects it stands inside them.
        const on = sidePointsOf(projector, rect, size);
        return grip.side ? on(grip.side.sx, grip.side.sz) : grip.kind === 'move' ? on(-1, 1, true) : on(1, 0, true);
    }
    const room = roomForGrips(box, size, grip.object.at.outlets?.length ?? 1);
    return {
        x: grip.kind === 'move' ? room.left : room.right,
        y: grip.kind === 'connect' ? (room.top + room.bottom) / 2 + (grip.slot - (grip.of - 1) / 2) * size : room.bottom,
    };
}

export function FieldGrips({ bus, copy, objects, selected, designing, hidden, armed, preview, ports }: {
    bus: StageBus; copy: AgentWorldCopy; objects: FieldObjects; selected: readonly string[]; designing: boolean; hidden: boolean;
    armed: { from: string; outlet?: string } | null; preview: FieldPreview; ports: FieldGripPorts;
}) {
    const grips = hidden ? [] : gripsOf(objects, selected, designing, copy);
    const els = useRef(new Map<string, HTMLButtonElement>());
    const root = useRef<HTMLDivElement>(null);
    const kept = useFocusKept(root, hidden);
    // Measured once a commit, never per frame.
    const [sizes] = useState(() => new SignSizes());
    useLayoutEffect(() => sizes.refresh(els.current.values()));
    // The action bar of the one selected object keeps clear of its grips. Its key is the stage's pick (`useFieldSelection`).
    const only = grips.length && selected.length === 1 ? selected[0]! : null;
    const placed = useRef<Placed | null>(null);
    /** Puts the grips where they stand in this projection; worked out again only when the view, the grips or a gesture on them changed. */
    const place = (projector: Projector): GripSpots => {
        const was = placed.current, { state } = preview;
        if (was?.view === projector.key && was.grips === grips && was.state === state) return was.spots;
        const at: { x: number; y: number }[] = [];
        let size = GRIP_PX;
        for (const grip of grips) {
            const el = els.current.get(grip.key), id = grip.object.row.id;
            if (!el) continue;
            const rect = previewRect(id, grip.object.at, state), box = screenBoxOf(projector, rect);
            const shown = box && (box.right - box.left >= DESIGN_MIN_PX || selected.includes(id)) ? box : null;
            // Shown first: a hidden grip has no size to measure.
            el.hidden = !shown;
            const px = shown ? sizes.get(el).height : 0;
            const point = shown && gripPoint(projector, grip, shown, px, rect);
            el.hidden = !point;
            if (!point) continue;
            el.style.left = `${Math.round(point.x)}px`;
            el.style.top = `${Math.round(point.y)}px`;
            if (id !== only) continue;
            at.push(point);
            if (px) size = px;
        }
        placed.current = { view: projector.key, grips, state, spots: { size, at } };
        return placed.current.spots;
    };
    useStageFrame(bus, place);
    const latest = useRef(place);
    useLayoutEffect(() => { latest.current = place; });
    useLayoutEffect(() => (only === null ? undefined : publishGripSpots(bus, only, (projector) => latest.current(projector))), [bus, only]);

    const press = (e: ReactPointerEvent<HTMLButtonElement>, grip: Grip) => {
        if (e.button !== 0) return;
        if (grip.kind === 'move') ports.onMove(e, grip.object.row.id);
        else if (grip.side) { if (!grip.object.at.collapsed) ports.onResize(e, grip.object, grip.side); }
        else ports.onConnect(e, grip.object.row.id, grip.outlet);
    };
    const onKey = (e: KeyboardEvent<HTMLButtonElement>, grip: Grip) => {
        const arrow = ARROWS[e.key];
        if (!arrow || grip.kind === 'connect') return;
        // The host's own arrow-key shortcuts act on the same selection: one press is one step.
        e.preventDefault();
        e.stopPropagation();
        const step = e.shiftKey ? BIG_STEP : STEP;
        if (!grip.side) ports.onNudge(grip.object.row.id, arrow[0] * step, arrow[1] * step);
        else if (grip.object.at.collapsed) ports.onExpand(grip.object.row.id);
        else ports.onGrow(grip.object, grip.side, arrow[0] * step, arrow[1] * step);
    };
    const onClick = (grip: Grip, byKey: boolean) => {
        if (grip.side && grip.object.at.collapsed) ports.onExpand(grip.object.row.id);
        else if (grip.kind === 'connect' && byKey) ports.onArm(grip.object.row.id, grip.outlet);
    };

    return <div ref={root} className="aw-grips" data-testid="aw-field-grips" {...kept}>{grips.map((grip) => {
        const id = grip.object.row.id, waiting = grip.kind === 'connect' && armed?.from === id && armed.outlet === grip.outlet;
        return <button key={grip.key} type="button" className="aw-handle aw-grip" data-m={grip.side?.name ? 'dot' : 'icon'} data-field-grip={grip.kind} data-side={grip.side?.id} data-object={id} hidden
            aria-label={grip.label} title={grip.label} {...(grip.kind === 'connect' ? { 'aria-pressed': waiting } : { 'aria-keyshortcuts': ARROW_KEYS })}
            ref={(el) => { if (el) els.current.set(grip.key, el); else els.current.delete(grip.key); }}
            onPointerDown={(e) => press(e, grip)} onKeyDown={(e) => onKey(e, grip)}
            onClick={(e) => onClick(grip, e.detail === 0)}>
            <i><Icon name={grip.icon} size={13} /></i>
        </button>;
    })}</div>;
}
