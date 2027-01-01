/**
 * The three drags of the field's grips (move, resize, connect) and their keyboard twins, as the grips' ports. A drag shows itself
 * in the preview and writes once, when it is put down, through the host's editing port; called off, it writes nothing.
 */

import type { PointerEvent as ReactPointerEvent } from 'react';
import { movedPastSlop, pressOf } from '@builderforce/stage3d/kit';
import type { Object3D } from 'three';
import type { GroundRect, WorldEditing } from '../../../viewSpec/worldEditing';
import type { StageBus } from '../../anchor/stageBus';
import { dragPointer } from '../../interaction/pointerDrag';
import { stagePickOf } from '../../interaction/stagePick';
import type { FieldGripPorts } from './FieldGrips';
import type { FieldObjects } from './fieldObjects';
import type { FieldPreview } from './fieldPreview';
import { liftObjects } from './liftObjects';
import { resizedFrom, resizeWrite } from './resizeSides';
import type { GroundPoint } from './ribbons';
import { worldCameraOf } from './worldCamera';

export interface FieldDragInput { editing: WorldEditing; objects: FieldObjects }

export function fieldDrags(bus: StageBus, scene: Object3D, preview: FieldPreview, input: () => FieldDragInput, arm: (id: string, outlet?: string) => void): FieldGripPorts {
    const { groundAt } = worldCameraOf(bus);
    /** What moves when this object is moved: the selection it is part of, else itself; never a locked object. */
    const moving = (id: string) => {
        const { editing, objects } = input();
        return (editing.selected.includes(id) ? editing.selected : [id]).filter((one) => { const at = objects.get(one)?.at; return at && !at.locked; });
    };
    const put = (ids: readonly string[], dx: number, dz: number) => {
        const { editing, objects } = input();
        editing.move(ids.map((id) => { const { x, z } = objects.get(id)!.at; return { id, x: x + dx, z: z + dz }; }));
    };
    const smallest = (id: string) => input().objects.get(id)?.at.resizable ?? { width: 1, depth: 1 };
    const started = (e: ReactPointerEvent<HTMLElement>) => { e.preventDefault(); e.currentTarget.focus({ preventScroll: true }); return pressOf(e); };

    return {
        onMove(e, id) {
            const from = started(e), ground = groundAt(e.clientX, e.clientY);
            if (!ground) return;
            const { editing } = input();
            if (!editing.selected.includes(id)) editing.select([id], 'only');
            const ids = editing.selected.includes(id) ? moving(id) : [id];
            const all = new Set([...ids, ...editing.carried(ids)]);
            const lift = liftObjects(scene, all);
            let by: GroundPoint = { x: 0, z: 0 };
            const done = () => { lift.restore(); preview.clear(); };
            dragPointer(e.currentTarget, e.pointerId, {
                move: (m) => {
                    const at = groundAt(m.clientX, m.clientY);
                    if (!at) return;
                    by = { x: at.x - ground.x, z: at.z - ground.z };
                    lift.offset(by.x, by.z);
                    preview.set({ offsets: new Map([...all].map((one) => [one, by])) });
                },
                up: (u) => { done(); if (movedPastSlop(from, u)) put(ids, by.x, by.z); },
                cancel: done,
            });
        },
        onResize(e, { row: { id }, at }, side) {
            const from = started(e), ground = groundAt(e.clientX, e.clientY);
            if (!ground) return;
            const least = smallest(id);
            let rect: GroundRect = at;
            dragPointer(e.currentTarget, e.pointerId, {
                move: (m) => {
                    const to = groundAt(m.clientX, m.clientY);
                    if (!to) return;
                    rect = resizedFrom(at, side, to.x - ground.x, to.z - ground.z, least);
                    preview.set({ size: { id, ...rect } });
                },
                up: (u) => { preview.clear(); if (movedPastSlop(from, u)) input().editing.resize(id, resizeWrite(side, rect)); },
                cancel: () => preview.clear(),
            });
        },
        onConnect(e, id, outlet) {
            const from = started(e), start = input().objects.get(id)?.at;
            if (!start) return;
            const target = (m: MouseEvent) => {
                const over = stagePickOf(bus)?.objectAt(m.clientX, m.clientY);
                return over && input().objects.has(over.key) && input().editing.canConnect(id, over.key) ? over.key : null;
            };
            dragPointer(e.currentTarget, e.pointerId, {
                move: (m) => { const to = groundAt(m.clientX, m.clientY); if (to) preview.set({ line: { from: start, to, allowed: target(m) !== null } }); },
                up: (u) => {
                    preview.clear();
                    // A press without a drag waits for the other end to be picked: the way in for a keyboard, and for a finger on a small screen.
                    if (!movedPastSlop(from, u)) { arm(id, outlet); return; }
                    const to = target(u);
                    if (to) input().editing.connect(id, to, outlet);
                },
                cancel: () => preview.clear(),
            });
        },
        onNudge: (id, dx, dz) => { const ids = moving(id); if (ids.length) put(ids, dx, dz); },
        onGrow: ({ row: { id }, at }, side, dx, dz) => {
            // An arrow along an edge moves nothing.
            if (side.sx * dx || side.sz * dz) input().editing.resize(id, resizeWrite(side, resizedFrom(at, side, dx, dz, smallest(id))));
        },
        onExpand: (id) => input().editing.expand?.(id),
        onArm: arm,
    };
}
