/**
 * The grips of the field's objects, in the layer's own overlay root: move (bottom left), resize (bottom right) and one connect
 * handle per way out (right side), on what is selected; in Design every object that can move shows its move grip. Each is a real
 * button: a drag moves, sizes or connects, and so do the arrow keys and Enter.
 */

import { useRef, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { Icon, type IconName } from '@builderforce/design-system/react';
import { fillTemplate } from '../../../template';
import type { AgentWorldCopy } from '../../../viewSpec/agentWorldTypes';
import type { StageBus } from '../../anchor/stageBus';
import { useStageFrame } from '../../interaction/project';
import type { FieldObject, FieldObjects } from './fieldObjects';
import { previewRect, type FieldPreview } from './fieldPreview';
import { roomForGrips, screenBoxOf } from './fieldScreen';

type GripKind = 'move' | 'resize' | 'connect';

interface Grip { key: string; kind: GripKind; object: FieldObject; label: string; icon: IconName; outlet?: string; slot: number; of: number }

export interface FieldGripPorts {
    /** A press on a grip starts its drag. */
    onMove(e: ReactPointerEvent<HTMLElement>, id: string): void;
    onResize(e: ReactPointerEvent<HTMLElement>, object: FieldObject): void;
    onConnect(e: ReactPointerEvent<HTMLElement>, id: string, outlet?: string): void;
    /** Arrow keys, design units. */
    onNudge(id: string, dx: number, dz: number): void;
    onGrow(object: FieldObject, dWidth: number, dDepth: number): void;
    onArm(id: string, outlet?: string): void;
}

/** An object narrower than this on the screen shows its Design grip only when it is selected. */
const DESIGN_MIN_PX = 40;
const STEP = 0.3, BIG_STEP = 1.5;
const ARROWS: Readonly<Record<string, readonly [number, number]>> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
const ARROW_KEYS = Object.keys(ARROWS).join(' ');

/** Which grips stand where: pure, so what a locked, a resizable and a deciding object offer is one rule. */
export function gripsOf(objects: FieldObjects, selected: readonly string[], designing: boolean, copy: Pick<AgentWorldCopy, 'gripLabel' | 'resizeLabel' | 'connectLabel' | 'connectOutletLabel'>): Grip[] {
    const grips: Grip[] = [];
    for (const id of designing ? new Set([...selected, ...objects.keys()]) : selected) {
        const object = objects.get(id);
        if (!object || object.at.locked) continue;
        const name = object.row.title;
        grips.push({ key: `move:${id}`, kind: 'move', object, icon: 'move', label: fillTemplate(copy.gripLabel, { name }), slot: 0, of: 1 });
        if (selected.length !== 1 || selected[0] !== id) continue;
        if (object.at.resizable) grips.push({ key: `resize:${id}`, kind: 'resize', object, icon: 'maximize', label: fillTemplate(copy.resizeLabel, { name }), slot: 0, of: 1 });
        const outlets = object.at.outlets?.length ? object.at.outlets : [undefined];
        outlets.forEach((outlet, slot) => grips.push({ key: `connect:${id}:${outlet?.id ?? ''}`, kind: 'connect', object, icon: 'link', slot, of: outlets.length,
            ...(outlet ? { outlet: outlet.id } : {}),
            label: outlet ? fillTemplate(copy.connectOutletLabel, { name, outlet: outlet.name }) : fillTemplate(copy.connectLabel, { name }) }));
    }
    return grips;
}

export function FieldGrips({ bus, copy, objects, selected, designing, hidden, armed, preview, ports }: {
    bus: StageBus; copy: AgentWorldCopy; objects: FieldObjects; selected: readonly string[]; designing: boolean; hidden: boolean;
    armed: { from: string; outlet?: string } | null; preview: FieldPreview; ports: FieldGripPorts;
}) {
    const grips = hidden ? [] : gripsOf(objects, selected, designing, copy);
    const els = useRef(new Map<string, HTMLButtonElement>());
    useStageFrame(bus, (projector) => {
        for (const grip of grips) {
            const el = els.current.get(grip.key);
            if (!el) continue;
            const id = grip.object.row.id;
            const box = screenBoxOf(projector, previewRect(id, grip.object.at, preview.state));
            const small = !!box && box.right - box.left < DESIGN_MIN_PX && !selected.includes(id);
            el.hidden = !box || small;
            if (!box || small) continue;
            const size = el.offsetHeight;
            const room = roomForGrips(box, size, grip.object.at.outlets?.length ?? 1);
            const y = grip.kind === 'connect' ? (room.top + room.bottom) / 2 + (grip.slot - (grip.of - 1) / 2) * size : room.bottom;
            el.style.left = `${Math.round(grip.kind === 'move' ? room.left : room.right)}px`;
            el.style.top = `${Math.round(y)}px`;
        }
    });

    const press = (e: ReactPointerEvent<HTMLButtonElement>, grip: Grip) => {
        if (e.button !== 0) return;
        if (grip.kind === 'move') ports.onMove(e, grip.object.row.id);
        else if (grip.kind === 'resize') ports.onResize(e, grip.object);
        else ports.onConnect(e, grip.object.row.id, grip.outlet);
    };
    const onKey = (e: KeyboardEvent<HTMLButtonElement>, grip: Grip) => {
        const arrow = ARROWS[e.key];
        if (!arrow || grip.kind === 'connect') return;
        // The host's own arrow-key shortcuts act on the same selection: one press is one step.
        e.preventDefault();
        e.stopPropagation();
        const step = e.shiftKey ? BIG_STEP : STEP;
        if (grip.kind === 'move') ports.onNudge(grip.object.row.id, arrow[0] * step, arrow[1] * step);
        else ports.onGrow(grip.object, arrow[0] * step, arrow[1] * step);
    };

    return <div className="aw-grips" data-testid="aw-field-grips">{grips.map((grip) => {
        const id = grip.object.row.id, waiting = grip.kind === 'connect' && armed?.from === id && armed.outlet === grip.outlet;
        return <button key={grip.key} type="button" className="aw-handle aw-grip" data-m="icon" data-field-grip={grip.kind} data-object={id} hidden
            aria-label={grip.label} title={grip.label} {...(grip.kind === 'connect' ? { 'aria-pressed': waiting } : { 'aria-keyshortcuts': ARROW_KEYS })}
            ref={(el) => { if (el) els.current.set(grip.key, el); else els.current.delete(grip.key); }}
            onPointerDown={(e) => press(e, grip)} onKeyDown={(e) => onKey(e, grip)}
            onClick={(e) => { if (grip.kind === 'connect' && e.detail === 0) ports.onArm(id, grip.outlet); }}>
            <i><Icon name={grip.icon} size={13} /></i>
        </button>;
    })}</div>;
}
