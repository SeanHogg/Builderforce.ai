/**
 * The grips of the field's objects, in the layer's own overlay root: move (bottom left), resize (bottom right, and every other
 * edge and corner of an object resized from all its sides) and one connect handle per way out (right side), on what is selected;
 * in Design every object that can move shows its move grip. Each is a real button: a drag moves, sizes or connects, and so do the
 * arrow keys and Enter.
 */

import { useRef, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { Icon, type IconName } from '@builderforce/design-system/react';
import type { Projector } from '@builderforce/stage3d/kit';
import { fillTemplate } from '../../../template';
import type { AgentWorldCopy } from '../../../viewSpec/agentWorldTypes';
import type { GroundRect } from '../../../viewSpec/worldEditing';
import type { StageBus } from '../../anchor/stageBus';
import { useFocusKept } from '../../interaction/badgeFocus';
import { GRIP_PX, liesOnGrips, NONE, putGrip, selectedGripSpots, useGripSpots, type GripSpots } from '../../interaction/gripSpots';
import { useStageFrame } from '../../interaction/project';
import { useStageCover, type StageCover } from '../../interaction/stageCover';
import type { FieldObject, FieldObjects } from './fieldObjects';
import { previewRect, type FieldPreview, type FieldPreviewState } from './fieldPreview';
import { keepGrips, roomForGrips, screenBoxOf, sidePointsOf, type ScreenBox, type ScreenPoint } from './fieldScreen';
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
const STEP = 0.3, BIG_STEP = 1.5;
const ARROWS: Readonly<Record<string, readonly [number, number]>> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
const ARROW_KEYS = Object.keys(ARROWS).join(' ');

type GripCopy = Pick<AgentWorldCopy, 'gripLabel' | 'resizeLabel' | 'resizeSideLabel' | 'expandToResize' | 'connectLabel' | 'connectOutletLabel'> & Partial<AgentWorldCopy>;

/** Which grips stand where: pure, so what a locked, a resizable, a put-away and a deciding object offer is one rule. */
export function gripsOf(objects: FieldObjects, selected: readonly string[], designing: boolean, copy: GripCopy, connectable = true): Grip[] {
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
        if (!connectable) continue;
        const outlets = object.at.outlets?.length ? object.at.outlets : [undefined];
        outlets.forEach((outlet, slot) => grips.push({ key: `connect:${id}:${outlet?.id ?? ''}`, kind: 'connect', object, icon: 'link', slot, of: outlets.length,
            ...(outlet ? { outlet: outlet.id } : {}),
            label: outlet ? fillTemplate(copy.connectOutletLabel, { name, outlet: outlet.name }) : fillTemplate(copy.connectLabel, { name }) }));
    }
    return grips;
}

/** Who keeps its place first: the corners, which say where the object ends, then what moves and connects it, then the edges. */
const rank = ({ side }: Grip): number => (!side ? 1 : side.sx && side.sz ? 0 : 2);

/** The grips of each object, in the order they are placed. */
function gripsByObject(grips: readonly Grip[]): Map<string, Grip[]> {
    const objects = new Map<string, Grip[]>();
    for (const grip of grips) {
        const own = objects.get(grip.object.row.id);
        if (own) own.push(grip); else objects.set(grip.object.row.id, [grip]);
    }
    for (const own of objects.values()) own.sort((a, b) => rank(a) - rank(b));
    return objects;
}

/** The grips as last placed, and what they were placed from. */
interface Placed { view: string; grips: readonly Grip[]; state: FieldPreviewState; covers: StageCover; elsewhere: GripSpots; spots: GripSpots }

/** Where a grip stands on the screen; null while it has no place there. */
function gripPoint(projector: Projector, grip: Grip, box: ScreenBox, size: number, rect: GroundRect): ScreenPoint | null {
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

export function FieldGrips({ bus, copy, objects, selected, designing, hidden, connectable, armed, preview, ports }: {
    bus: StageBus; copy: AgentWorldCopy; objects: FieldObjects; selected: readonly string[]; designing: boolean; hidden: boolean; connectable?: boolean | undefined;
    armed: { from: string; outlet?: string } | null; preview: FieldPreview; ports: FieldGripPorts;
}) {
    const grips = hidden ? [] : gripsOf(objects, selected, designing, copy, connectable);
    const els = useRef(new Map<string, HTMLButtonElement>());
    const root = useRef<HTMLDivElement>(null);
    const kept = useFocusKept(root, hidden);
    /** A selected object shows its grips here. */
    const holds = grips.some((grip) => selected.includes(grip.object.row.id));
    // The action bar of the one selected object keeps clear of its grips. Its key is the stage's pick (`useFieldSelection`); several have none.
    const shownFor = holds ? (selected.length === 1 ? selected[0]! : '') : null;
    const sizes = useGripSpots(bus, els, shownFor, (projector) => place(projector));
    const placed = useRef<Placed | null>(null);
    const coversOf = useStageCover(bus, () => root.current), objectsInHand = gripsByObject(grips);
    /** Where one object's grips would stand, and their side (px). */
    const stand = (projector: Projector, own: readonly Grip[], rect: GroundRect, picked: boolean) => {
        const box = screenBoxOf(projector, rect), shown = box && (box.right - box.left >= DESIGN_MIN_PX || picked) ? box : null;
        const standing: { el: HTMLElement; stands: ScreenPoint }[] = [];
        let px = 0;
        for (const grip of own) {
            const el = els.current.get(grip.key);
            if (!el) continue;
            // Shown first: a hidden grip has no size to measure.
            el.hidden = !shown;
            const side = shown ? sizes.get(el).height : 0;
            const stands = shown && gripPoint(projector, grip, shown, side, rect);
            el.hidden = !stands;
            if (!stands) continue;
            px = Math.max(px, side);
            standing.push({ el, stands });
        }
        return { standing, px: px || GRIP_PX };
    };
    /** Puts the grips where they stand in this projection; worked out again only when the view, what covers it, the grips or a gesture on them changed. */
    const place = (projector: Projector): GripSpots => {
        const was = placed.current, { state } = preview;
        // What is selected stands on the field, or is a piece of the room: asked only then, or the field would ask itself.
        const covers = coversOf(projector), elsewhere = holds ? NONE : selectedGripSpots(bus, projector);
        if (was?.view === projector.key && was.grips === grips && was.state === state && was.covers === covers && was.elsewhere === elsewhere) return was.spots;
        const at: ScreenPoint[] = [], spots = { size: GRIP_PX, at }, chosen = holds ? spots : elsewhere;
        for (const [id, own] of objectsInHand) {
            const picked = selected.includes(id), { standing, px } = stand(projector, own, previewRect(id, own[0]!.object.at, state), picked);
            if (picked) spots.size = px;
            keepGrips(standing.map((one) => one.stands), px, projector, covers).forEach((point, i) => {
                // `gripsOf` lists the selected objects first, so their grips are all known before another object's is asked about.
                putGrip(standing[i]!.el, point, !!point && !picked && liesOnGrips(chosen, point, px));
                if (point && picked) at.push(point);
            });
        }
        placed.current = { view: projector.key, grips, state, covers, elsewhere, spots };
        return spots;
    };
    useStageFrame(bus, place);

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

    // `data-selected`: the docked site sign stands behind these grips (siteSign.css).
    return <div ref={root} className="aw-grips" data-testid="aw-field-grips" data-selected={holds || undefined} {...kept}>{grips.map((grip) => {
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
