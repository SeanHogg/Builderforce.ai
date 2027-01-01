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
import { resizedFrom, resizeWrite, type ResizeSide } from './resizeSides';
import type { GroundPoint } from './ribbons';
import { worldCameraOf } from './worldCamera';

/** Of ONE render: the host turns a position into its own through the origin the objects were stood with. */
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
        // Somebody else may have deleted one while it was carried.
        const moves = ids.flatMap((id) => { const at = objects.get(id)?.at; return at ? [{ id, x: at.x + dx, z: at.z + dz }] : []; });
        if (moves.length) editing.move(moves);
    };
    /** The object with one side carried this far from where it stands NOW: the ground under its board may have moved since the press. */
    const resized = (id: string, side: ResizeSide, dx: number, dz: number): GroundRect | null => {
        const at = input().objects.get(id)?.at;
        return at ? resizedFrom(at, side, dx, dz, at.resizable ?? { width: 1, depth: 1 }) : null;
    };
    const resize = (id: string, side: ResizeSide, dx: number, dz: number) => {
        const rect = resized(id, side, dx, dz);
        if (rect) input().editing.resize(id, resizeWrite(side, rect));
    };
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
        onResize(e, { row: { id } }, side) {
            const from = started(e), ground = groundAt(e.clientX, e.clientY);
            if (!ground) return;
            let by: GroundPoint = { x: 0, z: 0 };
            dragPointer(e.currentTarget, e.pointerId, {
                move: (m) => {
                    const to = groundAt(m.clientX, m.clientY);
                    if (!to) return;
                    by = { x: to.x - ground.x, z: to.z - ground.z };
                    const rect = resized(id, side, by.x, by.z);
                    if (rect) preview.set({ size: { id, ...rect } });
                },
                up: (u) => { preview.clear(); if (movedPastSlop(from, u)) resize(id, side, by.x, by.z); },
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
        // An arrow along an edge moves nothing.
        onGrow: ({ row: { id } }, side, dx, dz) => { if (side.sx * dx || side.sz * dz) resize(id, side, dx, dz); },
        onExpand: (id) => input().editing.expand?.(id),
        onArm: arm,
    };
}
